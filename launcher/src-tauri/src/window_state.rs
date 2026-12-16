//! Remembers the launcher window's size, place and maximized state
//! (Settings › Game & folders › Remember window size), as VODKA 0.7.6 does.
//! Adapted from VODKA 0.7.6 `window_state.rs` (GPL-3.0-or-later).
//! Geometry lives beside the launcher config, out of the frontend config
//! snapshots so a delayed UI save cannot undo a move.
use std::{
    fs,
    path::Path,
    sync::{Arc, Mutex, mpsc},
    time::Duration,
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewWindow, Window, WindowEvent};

use crate::{Launcher, settings};

const FILE: &str = "launcher-window.json";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
struct Placement {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    maximized: bool,
}

#[derive(Clone, Copy)]
struct WorkArea {
    origin: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
    scale: f64,
}

impl From<&tauri::Monitor> for WorkArea {
    fn from(m: &tauri::Monitor) -> Self {
        Self {
            origin: m.work_area().position,
            size: m.work_area().size,
            scale: m.scale_factor(),
        }
    }
}

impl Placement {
    fn monitor(self, monitors: impl Iterator<Item = WorkArea>) -> Option<WorkArea> {
        // Use wide arithmetic even for invalid input and monitors left of the primary.
        let overlap = |p: i32, len: u32, start: i32, size: u32| {
            let end = i64::from(p) + i64::from(len);
            let limit = i64::from(start) + i64::from(size);
            (end.min(limit) - i64::from(p.max(start))).max(0)
        };
        let (area, monitor) = monitors
            .map(|m| {
                let x = overlap(self.x, self.width, m.origin.x, m.size.width);
                let y = overlap(self.y, self.height, m.origin.y, m.size.height);
                (x * y, m)
            })
            .max_by_key(|(area, _)| *area)?;
        (area > 0).then_some(monitor)
    }

    fn fit(self, monitors: impl Iterator<Item = WorkArea>, minimum: (f64, f64)) -> Option<Self> {
        if self.width < minimum.0 as u32
            || self.height < minimum.1 as u32
            || self.width > u16::MAX.into()
            || self.height > u16::MAX.into()
        {
            return None;
        }
        Some(self.clamp_to(self.monitor(monitors)?, minimum))
    }

    fn clamp_to(self, monitor: WorkArea, minimum: (f64, f64)) -> Self {
        let fit_axis = |pos: i32, size: u32, start: i32, available: u32, min: f64| {
            let size = size
                .max((min * monitor.scale).round() as u32)
                .min(available);
            let end = start.saturating_add_unsigned(available - size);
            (pos.clamp(start, end), size)
        };
        let (x, width) = fit_axis(
            self.x,
            self.width,
            monitor.origin.x,
            monitor.size.width,
            minimum.0,
        );
        let (y, height) = fit_axis(
            self.y,
            self.height,
            monitor.origin.y,
            monitor.size.height,
            minimum.1,
        );
        Self {
            x,
            y,
            width,
            height,
            ..self
        }
    }

    fn maximized_on(mut self, source: Option<WorkArea>, dest: WorkArea) -> Self {
        self.maximized = true;
        if let Some(source) = source {
            if source.origin == dest.origin && source.scale == dest.scale {
                return self;
            }
            // Move the *normal* rectangle by its logical offset from the work area.
            let scale = dest.scale / source.scale;
            let translate = |pos: i32, old: i32, new: i32| {
                (f64::from(new) + (f64::from(pos) - f64::from(old)) * scale).round() as i32
            };
            self.x = translate(self.x, source.origin.x, dest.origin.x);
            self.y = translate(self.y, source.origin.y, dest.origin.y);
            self.width = (f64::from(self.width) * scale).round() as u32;
            self.height = (f64::from(self.height) * scale).round() as u32;
        }
        self.clamp_to(dest, (0., 0.))
    }

    fn capture(
        window: &Window,
        previous: Option<Self>,
        moving: bool,
    ) -> tauri::Result<Option<Self>> {
        if window.is_minimized()? {
            return Ok(previous);
        }
        // The maximized rectangle must never become the restored rectangle.
        if window.is_maximized()? {
            return Ok(previous.map(|mut p| {
                p.maximized = true;
                if let Ok(Some(current)) = window.current_monitor() {
                    let source = window
                        .available_monitors()
                        .ok()
                        .and_then(|all| p.monitor(all.iter().map(WorkArea::from)));
                    p = p.maximized_on(source, WorkArea::from(&current));
                }
                p
            }));
        }
        let PhysicalPosition { x, y } = window.outer_position()?;
        let PhysicalSize { width, height } = window.inner_size()?;
        // Windows can deliver Moved before Resized updates the maximize flag.
        // Wait for Resized if both changed to avoid losing the normal rectangle.
        if width == 0
            || height == 0
            || (moving && previous.is_some_and(|p| (p.width, p.height) != (width, height)))
        {
            return Ok(previous);
        }
        Ok(Some(Self {
            x,
            y,
            width,
            height,
            maximized: false,
        }))
    }
}

#[derive(Default)]
struct Cache {
    enabled: bool,
    last: Option<Placement>,
    saved: Option<Placement>,
}

impl Cache {
    fn flush(&mut self, base: &Path) -> anyhow::Result<()> {
        if self.enabled
            && self.last != self.saved
            && let Some(state) = self.last
        {
            settings::atomic_write(&base.join(FILE), &serde_json::to_vec(&state)?)?;
            self.saved = self.last;
        }
        Ok(())
    }
}

pub struct Memory {
    cache: Arc<Mutex<Cache>>,
    changed: mpsc::SyncSender<()>,
}

impl Memory {
    pub fn set_enabled(&self, enabled: bool) {
        let mut cache = self.cache.lock().unwrap();
        if cache.enabled == enabled {
            return;
        }
        cache.enabled = enabled;
        if enabled {
            let _ = self.changed.try_send(());
        }
    }
}

fn flush(launcher: &Launcher, cache: &Mutex<Cache>) {
    if let Ok(_guard) = crate::settings_write(&launcher.settings_io)
        && let Err(error) = cache.lock().unwrap().flush(&launcher.base)
    {
        eprintln!("Saving launcher window state: {error:#}");
    }
}

fn read_saved(base: &Path) -> Option<Placement> {
    let bytes = fs::read(base.join(FILE)).ok()?;
    serde_json::from_slice(&bytes).ok()
}

/// Whether the player keeps the window's place (default on).
pub fn enabled(base: &Path) -> bool {
    crate::config::Config::load(base).map_or(true, |c| c.remember_window_state)
}

/// Before the window is shown: puts it where it was, if that still fits a
/// monitor, then starts remembering.
pub fn restore(app: &AppHandle, window: &WebviewWindow) {
    let launcher = app.state::<Launcher>().inner().clone();
    let base = launcher.base.clone();
    let enabled = enabled(&base);
    let saved = if enabled { read_saved(&base) } else { None };
    let config = &app.config().app.windows[0];
    let restore = saved.and_then(|p| {
        let monitors = app.available_monitors().ok()?;
        p.fit(
            monitors.iter().map(WorkArea::from),
            (
                config.min_width.unwrap_or_default(),
                config.min_height.unwrap_or_default(),
            ),
        )
    });
    let window = window.as_ref().window();
    if let Some(p) = restore {
        // Placement is best effort.
        let _ = window.set_position(PhysicalPosition::new(p.x, p.y));
        let _ = window.set_size(PhysicalSize::new(p.width, p.height));
        if p.maximized {
            let _ = window.maximize();
        }
    }
    let cache = Arc::new(Mutex::new(Cache {
        enabled,
        last: Placement::capture(&window, restore, false).unwrap_or(restore),
        saved,
    }));
    let (changed, pending) = mpsc::sync_channel(1);
    app.manage(Memory {
        cache: cache.clone(),
        changed,
    });
    // A bounded wakeup queue coalesces continuous dragging into one write after idle.
    std::thread::spawn(move || {
        while pending.recv().is_ok() {
            while pending.recv_timeout(Duration::from_millis(500)).is_ok() {}
            flush(&launcher, &cache);
        }
    });
}

pub fn event(window: &Window, event: &WindowEvent) {
    if window.label() != "main"
        || !matches!(
            event,
            WindowEvent::Moved(_) | WindowEvent::Resized(_) | WindowEvent::CloseRequested { .. }
        )
    {
        return;
    }
    let Some(memory) = window.try_state::<Memory>() else {
        return;
    };
    let previous = memory.cache.lock().unwrap().last;
    if let Ok(current) =
        Placement::capture(window, previous, matches!(event, WindowEvent::Moved(_)))
        && current != previous
    {
        memory.cache.lock().unwrap().last = current;
        let _ = memory.changed.try_send(());
    }
    if matches!(event, WindowEvent::CloseRequested { .. }) {
        flush(&window.state::<Launcher>(), &memory.cache);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MIN: (f64, f64) = (820., 560.);
    const NORMAL: Placement = Placement {
        x: 40,
        y: 80,
        width: 1040,
        height: 700,
        maximized: false,
    };

    fn monitor(x: i32, width: u32) -> WorkArea {
        WorkArea {
            origin: PhysicalPosition::new(x, 40),
            size: PhysicalSize::new(width, 1000),
            scale: 1.,
        }
    }

    #[test]
    fn maximized_move_translates_normal_bounds_and_dpi_only_once() {
        let a = monitor(0, 1920);
        let b = WorkArea {
            origin: PhysicalPosition::new(-2560, -80),
            size: PhysicalSize::new(2560, 1400),
            scale: 1.5,
        };
        let monitors = [a, b];
        let moved = NORMAL.maximized_on(NORMAL.monitor(monitors.into_iter()), b);
        assert_eq!(
            moved,
            Placement {
                x: -2500,
                y: -20,
                width: 1560,
                height: 1050,
                maximized: true
            }
        );
        assert_eq!(
            moved.maximized_on(moved.monitor(monitors.into_iter()), b),
            moved
        );
        assert_eq!(moved.fit(monitors.into_iter(), MIN), Some(moved));
        assert_eq!(
            moved.maximized_on(Some(b), a),
            Placement {
                maximized: true,
                ..NORMAL
            }
        );
    }

    #[test]
    fn selects_largest_intersection_and_clamps_to_work_area() {
        let saved = Placement {
            x: -980,
            y: -10,
            maximized: true,
            ..NORMAL
        };
        let fitted = saved
            .fit([monitor(0, 1920), monitor(-1280, 1280)].into_iter(), MIN)
            .unwrap();
        assert_eq!(
            fitted,
            Placement {
                x: -1040,
                y: 40,
                ..saved
            }
        );
        let smaller = Placement {
            width: 2400,
            height: 1400,
            ..NORMAL
        };
        assert_eq!(
            smaller.fit([monitor(0, 1280)].into_iter(), MIN),
            Some(Placement {
                x: 0,
                y: 40,
                width: 1280,
                height: 1000,
                ..NORMAL
            })
        );
        let scaled = WorkArea {
            scale: 1.5,
            ..monitor(0, 1600)
        };
        assert_eq!(
            NORMAL.fit([scaled].into_iter(), MIN),
            Some(Placement {
                width: 1230,
                height: 840,
                ..NORMAL
            })
        );
    }

    #[test]
    fn rejects_missing_displays_corrupt_dimensions_and_offscreen_coordinates() {
        assert_eq!(NORMAL.fit(std::iter::empty(), MIN), None);
        for p in [
            Placement {
                x: i32::MAX,
                ..NORMAL
            },
            Placement {
                x: i32::MIN,
                ..NORMAL
            },
            Placement { y: 1060, ..NORMAL },
            Placement {
                x: -1200,
                maximized: true,
                ..NORMAL
            },
            Placement {
                width: u32::MAX,
                ..NORMAL
            },
            Placement {
                height: 1,
                ..NORMAL
            },
        ] {
            assert_eq!(p.fit([monitor(0, 1920)].into_iter(), MIN), None);
        }
    }

}
