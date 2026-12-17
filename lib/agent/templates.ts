/**
 * Text files shipped in the Desktop Agent ZIP, inlined because Vercel's runtime
 * filesystem doesn't include arbitrary repo files. Source of truth is
 * `distribution/agent/*.template` (copied from the agent repo); templates.test.ts
 * fails if the two drift. `__VERSION__` is replaced by buildAgentZip().
 */

/** cmd.exe needs CRLF, and template literals always normalise to LF. */
const crlf = (text: string) => text.replace(/\n/g, '\r\n');

export const INSTALL_BAT = crlf(String.raw`@echo off
rem ===========================================================================
rem  FocusTracker Agent - Install.bat  (version __VERSION__)
rem
rem  Expects, in the same folder as this file:
rem    FocusTrackerAgent.exe   the agent
rem    config.json             configuration (server URL)
rem    Uninstall.bat           optional; copied to the install folder
rem
rem  Installs for the current user only. No administrator rights needed.
rem ===========================================================================
setlocal
title FocusTracker Agent Setup
cd /d "%~dp0"

set "EXE_NAME=FocusTrackerAgent.exe"
set "INSTALL_DIR=%LOCALAPPDATA%\FocusTracker"
set "CONFIG_DIR=%APPDATA%\FocusTracker"
set "EXE_PATH=%LOCALAPPDATA%\FocusTracker\FocusTrackerAgent.exe"
set "SHORTCUT=%APPDATA%\Microsoft\Windows\Start Menu\Programs\FocusTracker Agent.lnk"
set "RUN_KEY=HKCU\Software\Microsoft\Windows\CurrentVersion\Run"
set "RUN_NAME=FocusTrackerAgent"

echo.
echo  FocusTracker Agent - Installer (version __VERSION__)
echo  ====================================================
echo.

if not exist "%EXE_NAME%" goto :missing_exe
if not exist "config.json" goto :missing_config

rem --- Stop a running copy so its exe can be replaced ------------------------
taskkill /IM "%EXE_NAME%" /F >nul 2>&1
if not errorlevel 1 timeout /t 2 /nobreak >nul

rem --- Copy files -------------------------------------------------------------
echo  Installing to %INSTALL_DIR% ...
if not exist "%INSTALL_DIR%" mkdir "%INSTALL_DIR%"
if not exist "%CONFIG_DIR%" mkdir "%CONFIG_DIR%"

copy /Y "%EXE_NAME%" "%EXE_PATH%" >nul
if errorlevel 1 goto :copy_failed
copy /Y "config.json" "%CONFIG_DIR%\config.json" >nul
if errorlevel 1 goto :copy_failed
if exist "Uninstall.bat" copy /Y "Uninstall.bat" "%INSTALL_DIR%\Uninstall.bat" >nul

rem --- Start Menu shortcut ----------------------------------------------------
rem Paths are passed through environment variables so that quotes or
rem apostrophes in the user name can't break the PowerShell command.
echo  Creating Start Menu shortcut ...
set "FT_LNK=%SHORTCUT%"
set "FT_EXE=%EXE_PATH%"
set "FT_DIR=%INSTALL_DIR%"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:FT_LNK); $s.TargetPath = $env:FT_EXE; $s.WorkingDirectory = $env:FT_DIR; $s.Description = 'FocusTracker Agent'; $s.Save()" >nul 2>&1
if errorlevel 1 echo  WARNING: could not create the Start Menu shortcut.

rem --- Auto-start -------------------------------------------------------------
echo.
set "AUTOSTART=Y"
set /p "AUTOSTART=  Start automatically with Windows? (Y/n) "
if /i "%AUTOSTART%"=="n" goto :no_autostart
if /i "%AUTOSTART%"=="no" goto :no_autostart
reg add "%RUN_KEY%" /v "%RUN_NAME%" /t REG_SZ /d "\"%EXE_PATH%\"" /f >nul
if errorlevel 1 (echo  WARNING: could not enable auto-start.) else (echo  Auto-start enabled.)
goto :launch

:no_autostart
reg delete "%RUN_KEY%" /v "%RUN_NAME%" /f >nul 2>&1
echo  Auto-start not enabled.

rem --- Launch -----------------------------------------------------------------
:launch
start "" "%EXE_PATH%"

echo.
echo  ====================================================
echo   FocusTracker Agent was installed successfully.
echo.
echo   It is now running: look for the "F" icon in
echo   the system tray (click the ^^ arrow on the taskbar).
echo.
echo   NEXT STEP: click "Sign in with Browser" in the window
echo   that opens (or right-click the icon, Login...) and
echo   approve this PC in your browser.
echo.
echo   Installed to: %INSTALL_DIR%
echo   To uninstall: run Uninstall.bat in that folder.
echo  ====================================================
echo.
pause
exit /b 0

:missing_exe
echo  ERROR: %EXE_NAME% was not found next to this installer.
echo  Extract the whole download (zip) to a folder first, then run Install.bat.
goto :fail

:missing_config
echo  ERROR: config.json was not found next to this installer.
echo  Download the agent again from the FocusTracker web app.
goto :fail

:copy_failed
echo  ERROR: could not copy files to %INSTALL_DIR% or %CONFIG_DIR%.
echo  If the agent is still running, quit it from the tray icon and try again.
goto :fail

:fail
echo.
pause
exit /b 1
`);

export const UNINSTALL_BAT = crlf(String.raw`@echo off
rem ===========================================================================
rem  FocusTracker Agent - Uninstall.bat  (version __VERSION__)
rem
rem  Stops the agent and removes everything Install.bat created:
rem    %LOCALAPPDATA%\FocusTracker   (program, queue.json, agent.log)
rem    %APPDATA%\FocusTracker        (config.json, auth.json)
rem    the Start Menu shortcut and the auto-start registry entry
rem ===========================================================================
setlocal
title FocusTracker Agent Uninstall

set "EXE_NAME=FocusTrackerAgent.exe"
set "INSTALL_DIR=%LOCALAPPDATA%\FocusTracker"
set "CONFIG_DIR=%APPDATA%\FocusTracker"
set "SHORTCUT=%APPDATA%\Microsoft\Windows\Start Menu\Programs\FocusTracker Agent.lnk"
set "RUN_KEY=HKCU\Software\Microsoft\Windows\CurrentVersion\Run"
set "RUN_NAME=FocusTrackerAgent"

rem If this file is inside the folder we are about to delete, run a copy from
rem %TEMP% instead: cmd.exe fails if the running .bat file disappears.
if /i "%~dp0"=="%INSTALL_DIR%\" (
    copy /Y "%~f0" "%TEMP%\FocusTracker-Uninstall.bat" >nul
    "%TEMP%\FocusTracker-Uninstall.bat"
)

echo.
echo  FocusTracker Agent - Uninstaller
echo  ================================
echo.
echo  This stops the agent and deletes its program files, settings and any
echo  data that has not been uploaded yet.
echo.
set "CONFIRM=Y"
set /p "CONFIRM=  Uninstall FocusTracker Agent? (Y/n) "
if /i "%CONFIRM%"=="n" goto :cancelled
if /i "%CONFIRM%"=="no" goto :cancelled

echo.
echo  Stopping the agent ...
taskkill /IM "%EXE_NAME%" /F >nul 2>&1
if not errorlevel 1 timeout /t 2 /nobreak >nul

echo  Removing auto-start entry ...
reg delete "%RUN_KEY%" /v "%RUN_NAME%" /f >nul 2>&1

echo  Removing Start Menu shortcut ...
if exist "%SHORTCUT%" del /F /Q "%SHORTCUT%"

echo  Deleting %INSTALL_DIR% ...
if exist "%INSTALL_DIR%" rmdir /S /Q "%INSTALL_DIR%"
echo  Deleting %CONFIG_DIR% ...
if exist "%CONFIG_DIR%" rmdir /S /Q "%CONFIG_DIR%"

echo.
if exist "%INSTALL_DIR%" (
    echo  WARNING: some files in %INSTALL_DIR% could not be deleted.
    echo  Restart Windows and delete that folder by hand.
) else (
    echo  FocusTracker Agent has been uninstalled.
)
echo.
pause
exit /b 0

:cancelled
echo  Cancelled. Nothing was changed.
echo.
pause
exit /b 0
`);

export const README_TXT = crlf(String.raw`FocusTracker Agent (version __VERSION__)
========================================

The FocusTracker Agent runs in the background on your Windows PC and sends
your activity (active app, window title, idle time and periodic screenshots)
to your FocusTracker account. You connect it to your account by logging in
with your browser: there is no API key to enter.


INSTALL
-------
1. Extract the whole zip file to a folder (for example, your Downloads folder).
   Do not run the files from inside the zip.
2. Double-click Install.bat.
   - If Windows shows "Windows protected your PC", click "More info" and
     then "Run anyway".
3. Answer the question "Start automatically with Windows? (Y/n)".
   Press Enter for Yes, or type N and press Enter for No.
4. The agent starts. Look for the "F" icon in the system tray (click the
   ^ arrow at the right end of the taskbar if you don't see it).
5. Click "Sign in with Browser" in the window that opens, or right-click the
   icon and choose Login... . Your browser opens FocusTracker: sign in if
   asked, check that the code matches and approve. Tracking starts then.

After installing, you can delete the extracted folder.

The agent is installed for your Windows user only, in:
   %LOCALAPPDATA%\FocusTracker   (program and logs)
   %APPDATA%\FocusTracker        (settings and login: config.json, auth.json)


USING THE AGENT
---------------
The colour of the "F" icon shows what the agent is doing:
   green   tracking            amber   not logged in, paused or private time
   red     needs attention     grey    you are idle
           (login again, or no connection for a while: open Options...)

Right-click the tray icon:
   Login... / Logout   connect or disconnect this PC. After a logout nothing
                       is tracked or sent.
   Tracking mode       Automatic, Private Time (15 min, 30 min, 1 hour or
                       until you resume), Pause Tracking, Resume Tracking
   Open FocusTracker in Browser
   Force Synchronization   send your data now
   Options...          settings window: login, status,
                       screenshots, Start with Windows (also: click the icon)
   Open Log Folder
   Help                version and About
   Exit                stop the agent until you start it again

To start it again: Start menu > "FocusTracker Agent".


TURN OFF AUTO-START
-------------------
Either:
   - Right-click the tray icon > Options... and switch off
     "Start with Windows", or
   - Open Task Manager (Ctrl+Shift+Esc) > "Startup apps" tab, right-click
     "FocusTrackerAgent" and choose Disable, or
   - Run Install.bat again and answer N to the auto-start question.


UNINSTALL
---------
Run Uninstall.bat. You can find it in %LOCALAPPDATA%\FocusTracker
(paste that into the File Explorer address bar), or use the one from this
download. It stops the agent, removes the shortcut and auto-start entry, and
deletes all agent files and settings.


TROUBLESHOOTING
---------------
If the agent does not start, open %LOCALAPPDATA%\FocusTracker\agent.log
in Notepad and send it to your administrator.
`);
