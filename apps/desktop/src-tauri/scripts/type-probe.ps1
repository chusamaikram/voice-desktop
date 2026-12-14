# Opens a throwaway text box, runs the type_probe example against it, and
# prints what actually landed in the box.
#   powershell -ExecutionPolicy Bypass -File scripts/type-probe.ps1
param([string]$Probe = "$PSScriptRoot\..\target\debug\examples\type_probe.exe")

Add-Type -AssemblyName System.Windows.Forms
$expected = "Hello there, how are you? I am fine."

$form = New-Object Windows.Forms.Form
$form.Text = "Voice typing probe (closes itself)"
$form.Width = 640; $form.Height = 180; $form.TopMost = $true
$form.StartPosition = "CenterScreen"
$box = New-Object Windows.Forms.TextBox
$box.Multiline = $true; $box.Dock = "Fill"
$box.Font = New-Object Drawing.Font("Segoe UI", 14)
$form.Controls.Add($box)

$script:proc = $null
$form.Add_Shown({
    $form.Activate(); $box.Focus() | Out-Null
    $script:proc = Start-Process -FilePath $Probe -ArgumentList $form.Handle.ToInt64() -PassThru -NoNewWindow
})
$timer = New-Object Windows.Forms.Timer
$timer.Interval = 200
$timer.Add_Tick({
    if ($script:proc -and $script:proc.HasExited) {
        $timer.Stop()
        [Console]::WriteLine("EXIT=" + $script:proc.ExitCode)
        [Console]::WriteLine("GOT=[" + $box.Text + "]")
        [Console]::WriteLine("MATCH=" + ($box.Text -ceq $expected))
        $form.Close()
    }
})
$timer.Start()
[Windows.Forms.Application]::Run($form)
