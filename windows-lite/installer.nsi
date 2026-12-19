; =====================================================================================================
; iLife Lite для Windows — мастер установки (NSIS). Собирается скриптом make-installer.cjs: папка программы (dotnet publish) → iLife_Lite_Setup_vX.Y.Z.exe.
; Устанавливает для текущего пользователя (права администратора не нужны), по желанию в другую папку.
; Данные iLife лежат в %LOCALAPPDATA%\iLife Lite и при удалении программы остаются.
; =====================================================================================================
Unicode true
!ifndef VERSION
  !define VERSION "0.0.0"
!endif
!ifndef SRC
  !define SRC "stage"
!endif
!define APPNAME "iLife Desktop"
!define EXE "iLifeLite.exe"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\kz.drakkkkon.ilifelite"

!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "StrFunc.nsh"
${StrStr}
${UnStrStr}

Name "${APPNAME} ${VERSION}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\iLife Lite"
InstallDirRegKey HKCU "Software\kz.drakkkkon.ilifelite" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
BrandingText "iLife Desktop ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1049 "ProductName" "iLife Lite"
VIAddVersionKey /LANG=1049 "FileDescription" "Установка iLife Desktop"
VIAddVersionKey /LANG=1049 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1049 "LegalCopyright" "Личное некоммерческое приложение"

!define MUI_ICON "build\icon.ico"
!define MUI_UNICON "build\icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Установка iLife Desktop ${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "Мастер установит лёгкую версию iLife на этот компьютер: она занимает всего несколько мегабайт и использует Microsoft Edge WebView2, который уже есть в Windows 10 и 11.$\r$\n$\r$\nСам iLife открывается из интернета и обновляется сам.$\r$\n$\r$\nНажмите «Далее»."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Запустить iLife Desktop"
!define MUI_FINISHPAGE_TITLE "iLife Desktop установлен"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Russian"

Section "iLife Desktop" SecMain
  SectionIn RO
  ; закрыть запущенный iLife, иначе файлы не заменятся
  ; Old iLife Lite does not implement --shutdown; never launch it from setup.
  Sleep 1500
  nsExec::ExecToStack 'tasklist /FI "IMAGENAME eq ${EXE}" /NH'
  Pop $0
  Pop $1
  ${StrStr} $2 $1 "${EXE}"
  ${If} $2 != ""
    MessageBox MB_OK|MB_ICONEXCLAMATION "Сначала закройте iLife. В Desktop выберите Выход в системном трее, затем снова запустите мастер."
    Abort
  ${EndIf}
  SetOutPath "$INSTDIR"
  File /r "${SRC}\*.*"
  File "build\icon.ico"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\${APPNAME}"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\${APPNAME}.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\icon.ico"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\Удалить ${APPNAME}.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\${APPNAME}.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "Software\kz.drakkkkon.ilifelite" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REGKEY}" "Publisher" "Drakkkkon"
  WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
  ; нужен ли WebView2: в Windows 11 и свежей Windows 10 он есть; если нет — предложить скачать
  ReadRegStr $0 HKLM "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${If} $0 == ""
    ReadRegStr $0 HKCU "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${EndIf}
  ${If} $0 == ""
    ${IfNot} ${Silent}
      MessageBox MB_YESNO|MB_ICONINFORMATION "Для iLife Lite нужен бесплатный компонент Microsoft Edge WebView2, на этом компьютере его не нашли.$\r$\n$\r$\nОткрыть страницу загрузки?" IDNO +2
      ExecShell "open" "https://developer.microsoft.com/microsoft-edge/webview2/#download"
    ${EndIf}
  ${EndIf}
SectionEnd

Section "Автозапуск вместе с Windows" SecAutoStart
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "iLifeDesktop" '"$INSTDIR\${EXE}" --background'
SectionEnd

Function .onInit
  ; При обновлении сохраняем прежний выбор автозапуска.
  ReadRegStr $0 HKCU "Software\kz.drakkkkon.ilifelite" "InstallDir"
  ${If} $0 != ""
    ReadRegStr $1 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "iLifeDesktop"
    ${If} $1 == ""
      SectionSetFlags ${SecAutoStart} 0
    ${EndIf}
  ${EndIf}
FunctionEnd

Section "Uninstall"
  nsExec::ExecToStack 'tasklist /FI "IMAGENAME eq ${EXE}" /NH'
  Pop $0
  Pop $1
  ${UnStrStr} $2 $1 "${EXE}"
  ${If} $2 != ""
    MessageBox MB_OK|MB_ICONEXCLAMATION "Выйдите из iLife через системный трей и повторите удаление."
    Abort
  ${EndIf}
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "iLifeDesktop"
  Delete "$DESKTOP\${APPNAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APPNAME}"
  Delete "$INSTDIR\iLifeLite.exe"
  Delete "$INSTDIR\iLifeLite.exe.config"
  Delete "$INSTDIR\Microsoft.Web.WebView2.Core.dll"
  Delete "$INSTDIR\Microsoft.Web.WebView2.WinForms.dll"
  Delete "$INSTDIR\WebView2Loader.dll"
  Delete "$INSTDIR\icon.ico"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${REGKEY}"
  DeleteRegKey HKCU "Software\kz.drakkkkon.ilifelite"
SectionEnd
