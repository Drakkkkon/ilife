; =====================================================================================================
; iLife для Windows — мастер установки (NSIS). Собирается скриптом make-installer.cjs: папка программы win-unpacked → iLife_Setup_vX.Y.Z.exe.
; Устанавливает для текущего пользователя (права администратора не нужны), по желанию в другую папку.
; Данные iLife лежат в папке пользователя (%APPDATA%\iLife) и при удалении программы остаются.
; =====================================================================================================
Unicode true
!ifndef VERSION
  !define VERSION "0.0.0"
!endif
!ifndef SRC
  !define SRC "win-unpacked"
!endif
!define APPNAME "iLife"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\kz.drakkkkon.ilife"

!include "MUI2.nsh"
!include "LogicLib.nsh"

Name "${APPNAME} ${VERSION}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\${APPNAME}"
InstallDirRegKey HKCU "Software\kz.drakkkkon.ilife" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
BrandingText "iLife ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1049 "ProductName" "iLife"
VIAddVersionKey /LANG=1049 "FileDescription" "Установка iLife"
VIAddVersionKey /LANG=1049 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1049 "LegalCopyright" "Личное некоммерческое приложение"

!define MUI_ICON "build\icon.ico"
!define MUI_UNICON "build\icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Установка iLife ${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "Мастер установит iLife на этот компьютер.$\r$\n$\r$\nСам iLife открывается из интернета и обновляется сам, поэтому устанавливать новые версии заново не придётся.$\r$\n$\r$\nНажмите «Далее»."
!define MUI_FINISHPAGE_RUN "$INSTDIR\iLife.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Запустить iLife"
!define MUI_FINISHPAGE_TITLE "iLife установлен"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Russian"

Section "iLife" SecMain
  SectionIn RO
  ; закрыть запущенный iLife, иначе файлы не заменятся
  nsExec::Exec 'taskkill /F /IM iLife.exe'
  Pop $0
  Sleep 400
  SetOutPath "$INSTDIR"
  File /r "${SRC}\*.*"
  File "build\icon.ico"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\${APPNAME}"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\${APPNAME}.lnk" "$INSTDIR\iLife.exe" "" "$INSTDIR\icon.ico"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\Удалить ${APPNAME}.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\${APPNAME}.lnk" "$INSTDIR\iLife.exe" "" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "Software\kz.drakkkkon.ilife" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REGKEY}" "Publisher" "Drakkkkon"
  WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /F /IM iLife.exe'
  Pop $0
  Sleep 400
  Delete "$DESKTOP\${APPNAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APPNAME}"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${REGKEY}"
  DeleteRegKey HKCU "Software\kz.drakkkkon.ilife"
SectionEnd
