use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Hardware {
    pub gpu: Option<String>,
    pub vendor_id: Option<u32>,
    vram_bytes: Option<usize>,
    logical_cores: usize,
    os: String,
    /// The processor's name as Windows shows it (e.g. "AMD Ryzen 7 5700X").
    cpu: Option<String>,
    /// Installed memory in bytes.
    ram_bytes: Option<u64>,
}

#[cfg(windows)]
pub fn detect() -> Hardware {
    use windows::{
        Wdk::System::SystemServices::RtlGetVersion,
        Win32::{
            Graphics::Dxgi::{
                CreateDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE,
                DXGI_GPU_PREFERENCE_HIGH_PERFORMANCE, IDXGIAdapter1, IDXGIFactory1, IDXGIFactory6,
            },
            System::SystemInformation::OSVERSIONINFOW,
        },
        core::Interface,
    };

    let mut version = OSVERSIONINFOW {
        dwOSVersionInfoSize: std::mem::size_of::<OSVERSIONINFOW>() as u32,
        ..Default::default()
    };
    // DXGI fills the adapter descriptor and ntdll fills the sized version structure.
    let adapter = unsafe {
        CreateDXGIFactory1::<IDXGIFactory1>()
            .ok()
            .and_then(|factory| {
                let preferred = factory.cast::<IDXGIFactory6>().ok();
                (0..)
                    .map_while(|index| {
                        preferred
                            .as_ref()
                            .map_or_else(
                                || factory.EnumAdapters1(index),
                                |factory| {
                                    factory.EnumAdapterByGpuPreference::<IDXGIAdapter1>(
                                        index,
                                        DXGI_GPU_PREFERENCE_HIGH_PERFORMANCE,
                                    )
                                },
                            )
                            .ok()
                    })
                    .filter_map(|adapter| adapter.GetDesc1().ok())
                    .find(|desc| desc.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 == 0
                        && (desc.DedicatedVideoMemory > 0 || matches!(desc.VendorId, 0x10de | 0x1002 | 0x8086)))
            })
    };
    let os = if unsafe { RtlGetVersion(&mut version) }.is_ok() {
        let name = if version.dwBuildNumber >= 22000 {
            "Windows 11"
        } else {
            "Windows"
        };
        format!(
            "{name} · {}.{}.{}",
            version.dwMajorVersion, version.dwMinorVersion, version.dwBuildNumber
        )
    } else {
        "Windows".into()
    };
    Hardware {
        gpu: adapter.as_ref().map(|desc| {
            String::from_utf16_lossy(&desc.Description)
                .trim_end_matches('\0')
                .to_owned()
        }),
        vendor_id: adapter.as_ref().map(|desc| desc.VendorId),
        vram_bytes: adapter.map(|desc| desc.DedicatedVideoMemory),
        logical_cores: std::thread::available_parallelism().map_or(1, usize::from),
        os,
        cpu: cpu_name(),
        ram_bytes: ram_bytes(),
    }
}

/// The processor name Windows keeps in the registry for CPU 0.
#[cfg(windows)]
fn cpu_name() -> Option<String> {
    use windows::Win32::System::Registry::{HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ, RegGetValueW};
    use windows::core::w;
    let key = w!("HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0");
    let name = w!("ProcessorNameString");
    let mut data = [0u16; 128];
    let mut size = u32::try_from(std::mem::size_of_val(&data)).ok()?;
    // SAFETY: both names are NUL-terminated constants; size is the buffer's byte capacity.
    unsafe {
        RegGetValueW(
            HKEY_LOCAL_MACHINE,
            key,
            name,
            RRF_RT_REG_SZ,
            None,
            Some(data.as_mut_ptr().cast()),
            Some(&mut size),
        )
        .ok()
        .ok()?;
    }
    let len = (size as usize / 2).min(data.len());
    let text = String::from_utf16_lossy(&data[..len]);
    let text = text.trim_end_matches('\0').split_whitespace().collect::<Vec<_>>().join(" ");
    (!text.is_empty()).then_some(text)
}

#[cfg(windows)]
fn ram_bytes() -> Option<u64> {
    use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    let mut memory = MEMORYSTATUSEX {
        dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
        ..Default::default()
    };
    // SAFETY: dwLength is set as the call requires.
    unsafe { GlobalMemoryStatusEx(&mut memory) }.ok()?;
    Some(memory.ullTotalPhys)
}

#[cfg(not(windows))]
pub fn detect() -> Hardware {
    Hardware {
        gpu: None,
        vendor_id: None,
        vram_bytes: None,
        logical_cores: std::thread::available_parallelism().map_or(1, usize::from),
        os: std::env::consts::OS.to_owned(),
        cpu: None,
        ram_bytes: None,
    }
}

/// Windows 11 (build 22000+), where the launcher window can use the frosted
/// Acrylic glass background.
#[cfg(windows)]
pub fn windows_11() -> bool {
    use windows::{Wdk::System::SystemServices::RtlGetVersion, Win32::System::SystemInformation::OSVERSIONINFOW};
    let mut version = OSVERSIONINFOW {
        dwOSVersionInfoSize: std::mem::size_of::<OSVERSIONINFOW>() as u32,
        ..Default::default()
    };
    unsafe { RtlGetVersion(&mut version) }.is_ok() && version.dwBuildNumber >= 22000
}

#[cfg(not(windows))]
pub fn windows_11() -> bool {
    false
}

impl Hardware {
    /// The machine lines of the diagnostics report. Names only, never paths.
    pub(crate) fn report_lines(&self) -> String {
        format!(
            "OS: {}\nCPU: {}\nRAM (MiB): {}\nGPU: {}\nVRAM (MiB): {}\nLogical cores: {}\n",
            self.os,
            self.cpu.as_deref().unwrap_or("unknown"),
            self.ram_bytes.map_or("unknown".into(), |b| (b >> 20).to_string()),
            self.gpu.as_deref().unwrap_or("unknown"),
            self.vram_bytes.map_or("unknown".into(), |b| (b >> 20).to_string()),
            self.logical_cores,
        )
    }
}
