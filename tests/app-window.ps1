param(
  [Parameter(Mandatory)][int]$AppProcess,
  [Parameter(Mandatory)][ValidateSet('Resize','Close')][string]$Action,
  [int]$Width = 1050,
  [int]$Height = 740
)

$ErrorActionPreference = 'Stop'
Add-Type @'
using System;
using System.Runtime.InteropServices;

public static class QujingTestWindow {
    [DllImport("user32.dll")]
    public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")]
    public static extern uint GetDpiForWindow(IntPtr window);
    [DllImport("user32.dll")]
    public static extern bool SetWindowPos(IntPtr window, IntPtr insertAfter, int x, int y, int width, int height, uint flags);
    [DllImport("user32.dll")]
    public static extern bool PostMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
}
'@

[void][QujingTestWindow]::SetThreadDpiAwarenessContext([IntPtr](-4))
$process = Get-Process -Id $AppProcess
if ($process.ProcessName -ne 'QujingStudio' -or $process.MainWindowTitle -notlike '取景室*') {
  throw 'The process does not own the expected studio test window.'
}
$handle = $process.MainWindowHandle
if ($Action -eq 'Close') {
  if (![QujingTestWindow]::PostMessage($handle, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero)) {
    throw 'Unable to close the studio window.'
  }
} else {
  $scale = [QujingTestWindow]::GetDpiForWindow($handle) / 96
  $pixelsWide = [int][Math]::Round($Width * $scale)
  $pixelsHigh = [int][Math]::Round($Height * $scale)
  if ($scale -le 0 -or ![QujingTestWindow]::SetWindowPos($handle, [IntPtr]::Zero, 0, 0, $pixelsWide, $pixelsHigh, 0x16)) {
    throw 'Unable to resize the studio window.'
  }
}
