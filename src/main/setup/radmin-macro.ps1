# Radmin has no command line, so its window is driven through Windows UI Automation: no mouse or keyboard
# events, and every step is read back, so a player touching the window only costs another attempt.
# Elements are found by class and position, which do not change with the interface language.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Drawing
# The network menu only answers a right click; it is posted to Radmin's window, so the real mouse stays put.
Add-Type -ReferencedAssemblies System.Drawing -Namespace Glub -Name Window -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
[DllImport("user32.dll")] public static extern bool ScreenToClient(IntPtr window, ref System.Drawing.Point point);
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
'@
$null = [Glub.Window]::SetProcessDPIAware()

$network = $env:GLUB_RADMIN_NETWORK
$password = $env:GLUB_RADMIN_PASSWORD
$isOwner = $env:GLUB_RADMIN_IS_OWNER -eq 'true'
$operation = $env:GLUB_RADMIN_OPERATION
$executable = $env:GLUB_RADMIN_EXECUTABLE

$REGISTRY_KEY = 'HKLM:\SOFTWARE\WOW6432Node\Famatech\RadminVPN\1.0'
$NETWORK_MENU_INDEX = 1
# Entries of a network's menu; only an administrator's has the one that deletes it.
$LEAVE_ENTRY = 2
$DELETE_ENTRY = 3
$PROPERTIES_ENTRY = 5
$ADMIN_ENTRY_COUNT = 6
$MOUSE_RIGHT_DOWN = 0x204
$MOUSE_RIGHT_UP = 0x205
$MOUSE_RIGHT_BUTTON_HELD = [IntPtr]2
$COORDINATE_BITS = 16
$COORDINATE_MASK = 0xFFFF
# Just inside the network's name, so the click lands on its row.
$CLICK_INSET_PIXELS = 5
$POWERED_ON = 1
$POLL_MILLISECONDS = 50
$CREATE = @{ item = 0; dialog = 'CDlgCreateNetwork'; done = 'created' }
$JOIN = @{ item = 1; dialog = 'CDlgJoinNetwork'; done = 'joined' }
$ATTEMPTS = 3
$WINDOW_WAIT_SECONDS = 20
$ONLINE_WAIT_SECONDS = 20
$LIST_WAIT_SECONDS = 5
$ANSWER_WAIT_SECONDS = 15

$Element = [System.Windows.Automation.AutomationElement]
$Everything = [System.Windows.Automation.Condition]::TrueCondition

function Wait-Until([scriptblock]$condition, $seconds) {
  $clock = [Diagnostics.Stopwatch]::StartNew()
  do {
    if (& $condition) { return $true }
    Start-Sleep -Milliseconds $POLL_MILLISECONDS
  } while ($clock.Elapsed.TotalSeconds -lt $seconds)
  return $false
}

function Find-InRadmin($condition) {
  foreach ($process in @(Get-Process RvRvpnGui -ErrorAction SilentlyContinue)) {
    $own = New-Object System.Windows.Automation.PropertyCondition $Element::ProcessIdProperty, $process.Id
    foreach ($window in $Element::RootElement.FindAll('Children', $own)) { $window.FindAll('Subtree', $condition) }
  }
}

function Get-RadminElements { Find-InRadmin $Everything }
function Get-Parts($container, $class) { @($container.FindAll('Descendants', (New-Object System.Windows.Automation.PropertyCondition $Element::ClassNameProperty, $class))) }
function Get-ByClass($class) { @(Find-InRadmin (New-Object System.Windows.Automation.PropertyCondition $Element::ClassNameProperty, $class)) }
function Get-ByType($type) { @(Get-RadminElements | Where-Object { $_.Current.ControlType.ProgrammaticName -eq "ControlType.$type" }) }
function Get-Pattern($target, $name) { $target.GetCurrentPattern(("System.Windows.Automation.${name}Pattern" -as [type])::Pattern) }
function Find-NetworkLabel { Get-ByClass 'QElideLabel' | Where-Object { $_.Current.Name -ceq $network } | Select-Object -First 1 }
function Test-Member { $null -ne (Find-NetworkLabel) }
# Either the exact name or a question about it, in whatever language Radmin is; the "last administrator" box matches neither and would delete.
function Test-AsksAbout($dialog) {
  @($dialog.FindAll('Descendants', $Everything) | Where-Object { $_.Current.Name -ceq $network -or $_.Current.Name.Contains(" $network`?") }).Count -gt 0
}
function Test-Online { (Get-ItemProperty $REGISTRY_KEY).PowerOn -eq $POWERED_ON }

function Close-Dialogs {
  foreach ($dialog in @(Get-RadminElements | Where-Object { $_.Current.ClassName -like 'CDlg*' })) { (Get-Pattern $dialog 'Window').Close() }
}

function Connect-Radmin {
  $box = (Get-ByType 'CheckBox')[0]
  # Toggle only redraws the switch; Invoke clicks it, so it must start from the off position.
  $toggle = Get-Pattern $box 'Toggle'
  if ($toggle.Current.ToggleState -eq 'On') { $toggle.Toggle() }
  (Get-Pattern $box 'Invoke').Invoke()
  return Wait-Until { Test-Online } $ONLINE_WAIT_SECONDS
}

function Open-Dialog($action) {
  $barNames = @(Get-ByType 'MenuItem' | ForEach-Object { $_.Current.Name })
  (Get-Pattern (Get-ByType 'MenuItem')[$NETWORK_MENU_INDEX] 'ExpandCollapse').Expand()
  $null = Wait-Until {
    $script:entries = @(Get-ByType 'MenuItem' | Where-Object { $barNames -notcontains $_.Current.Name })
    $script:entries.Count -gt $action.item
  } $LIST_WAIT_SECONDS
  (Get-Pattern $script:entries[$action.item] 'Invoke').Invoke()
  return Wait-Until { (Get-ByClass $action.dialog).Count -gt 0 } $LIST_WAIT_SECONDS
}

# The first field is the name; every other one takes the password.
function Submit-Dialog {
  $fields = Get-ByClass 'CCustomLineEdit'
  for ($index = 0; $index -lt $fields.Count; $index++) {
    $value = if ($index -eq 0) { $network } else { $password }
    (Get-Pattern $fields[$index] 'Value').SetValue($value)
  }
  if ((Get-Pattern $fields[0] 'Value').Current.Value -cne $network) { return $false }
  $confirm = (Get-ByClass 'SVGPushButton')[0]
  if (-not $confirm.Current.IsEnabled) { return $false }
  (Get-Pattern $confirm 'Invoke').Invoke()
  return $true
}

# Success is the network showing in the list, even if some tooltip showed up on the way. A refusal is Radmin's
# balloon over the dialog. Neither, such as the player closing the window, gets another attempt.
function Invoke-Action($action) {
  for ($attempt = 1; $attempt -le $ATTEMPTS; $attempt++) {
    try {
      Close-Dialogs
      if (-not (Open-Dialog $action) -or -not (Submit-Dialog)) { continue }
      $script:refusal = $null
      $null = Wait-Until {
        $script:refusal = Get-ByClass 'QTipLabel' | ForEach-Object { $_.Current.Name } | Select-Object -First 1
        $script:refusal -or (Get-ByClass $action.dialog).Count -eq 0 -or (Test-Member)
      } $ANSWER_WAIT_SECONDS
      $settleSeconds = if ($script:refusal) { 0 } else { $LIST_WAIT_SECONDS }
      if (Wait-Until { Test-Member } $settleSeconds) { return $action.done }
      if ($script:refusal -and (Get-ByClass $action.dialog).Count -gt 0) { return "rejected`n$script:refusal" }
    } catch {
      [Console]::Error.WriteLine($_.Exception.Message)
    }
  }
  return 'unavailable'
}

function Open-NetworkMenu {
  $window = (Get-ByClass 'CMainWnd')[0]
  (Get-Pattern $window 'Window').SetWindowVisualState('Normal')
  # A minimized window has no rows to click until it is laid out again.
  $null = Wait-Until { -not (Find-NetworkLabel).Current.BoundingRectangle.IsEmpty } $LIST_WAIT_SECONDS
  $handle = [IntPtr]$window.Current.NativeWindowHandle
  $area = (Find-NetworkLabel).Current.BoundingRectangle
  $point = New-Object System.Drawing.Point ([int]($area.X + $CLICK_INSET_PIXELS)), ([int]($area.Y + $area.Height / 2))
  $null = [Glub.Window]::ScreenToClient($handle, [ref]$point)
  $position = [IntPtr](($point.Y -shl $COORDINATE_BITS) -bor ($point.X -band $COORDINATE_MASK))
  $null = [Glub.Window]::PostMessage($handle, $MOUSE_RIGHT_DOWN, $MOUSE_RIGHT_BUTTON_HELD, $position)
  $null = [Glub.Window]::PostMessage($handle, $MOUSE_RIGHT_UP, [IntPtr]::Zero, $position)
  $null = Wait-Until { (Get-ByClass 'QMenu').Count -gt 0 } $LIST_WAIT_SECONDS
  $menu = (Get-ByClass 'QMenu')[0]
  @{ window = $menu; entries = @($menu.FindAll('Descendants', $Everything) | Where-Object { $_.Current.ControlType.ProgrammaticName -eq 'ControlType.MenuItem' }) }
}

# The window opened by a menu entry is only trusted if it names this network: another row may have taken the click.
function Open-NetworkWindow($menu, $entry, $class) {
  (Get-Pattern $menu.entries[$entry] 'Invoke').Invoke()
  $null = Wait-Until { (Get-ByClass $class).Count -gt 0 } $LIST_WAIT_SECONDS
  $dialog = (Get-ByClass $class)[0]
  if (Test-AsksAbout $dialog) { return $dialog }
  (Get-Pattern $dialog 'Window').Close()
  throw 'A janela aberta é de outra rede'
}

function Remove-Network {
  if (-not (Test-Member)) { return 'gone' }
  $menu = Open-NetworkMenu
  $isDeleting = $isOwner -and $menu.entries.Count -eq $ADMIN_ENTRY_COUNT
  $dialog = Open-NetworkWindow $menu $(if ($isDeleting) { $DELETE_ENTRY } else { $LEAVE_ENTRY }) 'CMessageBox'
  # The first button confirms.
  (Get-Pattern (Get-Parts $dialog 'QPushButton')[0] 'Invoke').Invoke()
  if (Wait-Until { -not (Test-Member) } $ANSWER_WAIT_SECONDS) { return 'gone' }
  return 'unavailable'
}

function Set-NetworkPassword {
  $menu = Open-NetworkMenu
  if ($menu.entries.Count -ne $ADMIN_ENTRY_COUNT) {
    (Get-Pattern $menu.window 'Window').Close()
    return 'unavailable'
  }
  $dialog = Open-NetworkWindow $menu $PROPERTIES_ENTRY 'CDlgNetworkProperties'
  $changing = (Get-Parts $dialog 'QCheckBox')[-1]
  # Like the power switch, only a click enables the fields.
  if ((Get-Pattern $changing 'Toggle').Current.ToggleState -ne 'On') { (Get-Pattern $changing 'Invoke').Invoke() }
  # The click is answered later, and the fields stay locked until then.
  $null = Wait-Until { (Get-Parts $dialog 'CCustomLineEdit')[-1].Current.IsEnabled } $LIST_WAIT_SECONDS
  # The window's other field is not about the password: only the last two are the password and its confirmation.
  foreach ($field in Get-Parts $dialog 'CCustomLineEdit' | Select-Object -Last 2) { (Get-Pattern $field 'Value').SetValue($password) }
  (Get-Pattern (Get-Parts $dialog 'SVGPushButton')[0] 'Invoke').Invoke()
  if (Wait-Until { (Get-ByClass 'CDlgNetworkProperties').Count -eq 0 } $ANSWER_WAIT_SECONDS) { return 'changed' }
  return 'unavailable'
}

function Join-Network {
  if (Test-Member) { return 'member' }
  $result = Invoke-Action $JOIN
  if ($result -like 'rejected*' -and $isOwner) { $result = Invoke-Action $CREATE }
  return $result
}

function Invoke-Operation {
  $hasWindow = { (Get-ByClass 'CMainWnd').Count -gt 0 }
  $wasClosed = -not (& $hasWindow)
  if ($wasClosed) {
    Start-Process -FilePath $executable -ArgumentList '/show'
    if (-not (Wait-Until $hasWindow $WINDOW_WAIT_SECONDS)) { return 'unavailable' }
  }
  $wasOffline = -not (Test-Online)
  if ($wasOffline -and -not (Connect-Radmin)) { return 'unavailable' }
  Close-Dialogs
  try {
    # Radmin fills the list a moment after opening or connecting; otherwise it is already there to read.
    if ($wasClosed -or $wasOffline) { $null = Wait-Until { Test-Member } $LIST_WAIT_SECONDS }
    $result = switch ($operation) {
      'join' { Join-Network }
      'leave' { Remove-Network }
      'password' { Set-NetworkPassword }
    }
  } finally {
    # A step that failed halfway must not leave its window open.
    Close-Dialogs
  }
  if ($wasClosed -or $result -ne 'member') { (Get-Pattern (Get-ByClass 'CMainWnd')[0] 'Window').SetWindowVisualState('Minimized') }
  return $result
}

Invoke-Operation
