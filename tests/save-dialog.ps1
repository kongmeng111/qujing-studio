param(
  [Parameter(Mandatory)][int]$AppProcess,
  [Parameter(Mandatory)][string]$Destination
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type @'
using System;
using System.Runtime.InteropServices;

public static class QujingTestDialog {
    [DllImport("user32.dll", EntryPoint = "SendMessageW")]
    public static extern IntPtr SendMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")]
    public static extern bool PostMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
}
'@
$elementType = [Windows.Automation.AutomationElement]
$scope = [Windows.Automation.TreeScope]
$root = $elementType::RootElement
$processCondition = [Windows.Automation.PropertyCondition]::new($elementType::ProcessIdProperty, $AppProcess)
$nameCondition = [Windows.Automation.PropertyCondition]::new($elementType::NameProperty, '保存到电脑')
$dialogClass = [Windows.Automation.PropertyCondition]::new($elementType::ClassNameProperty, '#32770')
$dialogKind = [Windows.Automation.OrCondition]::new($nameCondition, $dialogClass)
$dialogCondition = [Windows.Automation.AndCondition]::new($processCondition, $dialogKind)
$fileHostCondition = [Windows.Automation.PropertyCondition]::new($elementType::AutomationIdProperty, 'FileNameControlHost')
$fileCondition = [Windows.Automation.PropertyCondition]::new($elementType::AutomationIdProperty, '1001')
$saveCondition = [Windows.Automation.PropertyCondition]::new($elementType::AutomationIdProperty, '1')
$deadline = (Get-Date).AddSeconds(15)
do {
  $window = $root.FindFirst($scope::Children, $dialogCondition)
  if (!$window) {
    foreach ($owner in $root.FindAll($scope::Children, $processCondition)) {
      $window = $owner.FindFirst($scope::Descendants, $dialogCondition)
      if ($window) { break }
    }
  }
  if ($window) {
    $fieldHost = $window.FindFirst($scope::Descendants, $fileHostCondition)
    $field = if ($fieldHost) { $fieldHost.FindFirst($scope::Descendants, $fileCondition) }
    $button = $window.FindAll($scope::Descendants, $saveCondition) | Where-Object { $_.Current.Name -match '保存|Save' } | Select-Object -First 1
    if ($field -and $button) {
      $valuePattern = $null
      $invokePattern = $null
      if ($field.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern, [ref]$valuePattern) -and
          $button.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern, [ref]$invokePattern)) {
        $valuePattern.SetValue($Destination)
        $invokePattern.Invoke()
        exit
      }
      $fileHandle = [IntPtr]$field.Current.NativeWindowHandle
      $buttonHandle = [IntPtr]$button.Current.NativeWindowHandle
      if ($fileHandle -ne [IntPtr]::Zero -and $buttonHandle -ne [IntPtr]::Zero) {
        # Enter characters through the edit control so the shell receives its change notifications.
        [void][QujingTestDialog]::SendMessage($fileHandle, 0x00B1, [IntPtr]::Zero, [IntPtr](-1))
        foreach ($character in $Destination.ToCharArray()) {
          [void][QujingTestDialog]::SendMessage($fileHandle, 0x0102, [IntPtr][int]$character, [IntPtr]1)
        }
        $dialogHandle = [IntPtr]$window.Current.NativeWindowHandle
        if ($dialogHandle -eq [IntPtr]::Zero -or
            ![QujingTestDialog]::PostMessage($dialogHandle, 0x0111, [IntPtr]1, $buttonHandle)) {
          throw 'Windows rejected the save button action.'
        }
        exit
      }
    }
  }
  Start-Sleep -Milliseconds 180
} while ((Get-Date) -lt $deadline)
throw 'Could not find the native Save dialog and file name field.'
