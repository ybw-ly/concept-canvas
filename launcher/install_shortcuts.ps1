$ws = New-Object -ComObject WScript.Shell
$desktop = [Environment]::GetFolderPath('Desktop')
$start = [Environment]::GetFolderPath('Programs')
$tools = Join-Path $desktop '工具'
if (-not (Test-Path -LiteralPath $tools)) {
  New-Item -ItemType Directory -Path $tools | Out-Null
}
$paths = @(
  (Join-Path $tools '织 · 概念画布.lnk'),
  (Join-Path $start '织 · 概念画布.lnk')
)
foreach ($p in $paths) {
  $lnk = $ws.CreateShortcut($p)
  $lnk.TargetPath = 'C:\Windows\System32\wscript.exe'
  $lnk.Arguments = '"<WORKSPACE>\agentworkplace3\weave\launcher\launch.vbs"'
  $lnk.WorkingDirectory = '<WORKSPACE>\agentworkplace3\weave\launcher'
  $lnk.IconLocation = '<WORKSPACE>\agentworkplace3\weave\launcher\icon.ico,0'
  $lnk.Description = '织 · 概念画布'
  $lnk.WindowStyle = 1
  $lnk.Save()
  Write-Output "created: $p"
}
