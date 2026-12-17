$root = Split-Path -Parent $PSScriptRoot
$pattern = '*' + $root + '\server.mjs*'
$procs = Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like $pattern }
if ($procs) {
  $procs | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  Write-Host 'Gesture Fluid server stopped.'
} else {
  Write-Host 'Gesture Fluid server is not running.'
}
