; =====================================================================================================
; iLife для Windows — мастер установки (NSIS). Собирается скриптом make-installer.cjs: оболочка (dotnet publish) и файлы сайта (site) → iLife_Desktop_Setup_vX.Y.Z.exe.
; Устанавливает для текущего пользователя (права администратора не нужны), по желанию в другую папку.
; Данные iLife лежат в %LOCALAPPDATA%\iLife Lite и при удалении программы остаются.
;
; Порядок: закрыть iLife → убрать следы прерванной установки → место на диске → копия программы и записей (SHA-256) →
; новая версия в <папка>\update-new (SHA-256) → прежние файлы в update-old, новые на место → сверка → реестр → готово.
; Списки сумм: program.sha256 и data.sha256 рядом с копиями. Без SHA-256 установка не начинается.
; До последнего шага всё можно вернуть. Обновление кладёт копии в previous, переустановка той же версии — в reinstall.
; Коды (/S): 0 установлено; 2 iLife открыта; 3 копия не получилась, замена не начата; 4 новая версия не поставлена, прежняя на месте
; и сверена; 5 прежнюю вернуть не удалось. При 2–5 записи не изменены. После 5 установка сама не повторяется: нужен ключ /REPAIR
; или «Да» в окне, причина — в <данные>\update-diagnostics.ini. Описание для Hub: docs/release/KODY_USTANOVSHCHIKA.md
; =====================================================================================================
Unicode true
!ifndef VERSION
  !define VERSION "0.0.0"
!endif
!ifndef SRC
  !define SRC "stage"
!endif
; TEST — отдельная проверочная программа 3.0: своя папка, свои ключи реестра и свои данные. Установленная iLife не затрагивается.
!ifdef TEST
  !define APPNAME "iLife 3.0 Test"
  !define APPKEY "kz.drakkkkon.ilifelite.test"
  !define RUNNAME "iLifeDesktopTest"
  !define DATANAME "iLife 3.0 Test"
  !define DIRNAME "iLife 3.0 Test"
!else
  !define APPNAME "iLife Desktop"
  !define APPKEY "kz.drakkkkon.ilifelite"
  !define RUNNAME "iLifeDesktop"
  !define DATANAME "iLife Lite"
  !define DIRNAME "iLife Lite"
!endif
!ifndef FILEVER
  !define FILEVER "${VERSION}.0"
!endif
!define EXE "iLifeLite.exe"
!define DATA "$LOCALAPPDATA\${DATANAME}"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APPKEY}"

!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"

Name "${APPNAME} ${VERSION}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\${DIRNAME}"
InstallDirRegKey HKCU "Software\${APPKEY}" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
BrandingText "${APPNAME} ${VERSION}"
VIProductVersion "${FILEVER}"
VIAddVersionKey /LANG=1049 "ProductName" "${APPNAME}"
VIAddVersionKey /LANG=1049 "FileDescription" "Установка ${APPNAME}"
VIAddVersionKey /LANG=1049 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1049 "LegalCopyright" "Личное некоммерческое приложение"

!define MUI_ICON "build\icon.ico"
!define MUI_UNICON "build\icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Установка ${APPNAME} ${VERSION}"
!ifdef TEST
!define MUI_WELCOMEPAGE_TEXT "Тестовая сборка iLife 3.0. Она ставится рядом с обычной iLife и хранит записи отдельно: ваши настоящие данные не затрагиваются.$\r$\n$\r$\nНажмите «Далее»."
!else
!define MUI_WELCOMEPAGE_TEXT "Мастер установит лёгкую версию iLife на этот компьютер: она использует Microsoft Edge WebView2, который уже есть в Windows 10 и 11, и работает без интернета.$\r$\n$\r$\nПеред обновлением мастер сохранит прежнюю версию и копию записей, к версии можно вернуться из меню iLife в трее.$\r$\n$\r$\nНажмите «Далее»."
!endif
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Запустить ${APPNAME}"
!define MUI_FINISHPAGE_TITLE "${APPNAME}: установка завершена"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Russian"

!ifndef FILES
  !error "Нужны число и размер файлов: собирайте через make-installer.cjs"
!endif
Var OldVer      ; версия, которая стоит сейчас
Var HadOld      ; 1 — программа уже стояла
Var Slot        ; куда кладутся копии: previous или reinstall
Var Bad         ; что не получилось; пусто — всё хорошо
Var Restored    ; 1 — прежняя версия возвращена и сверена
Var Broken      ; 1 — прошлый возврат не удался: на месте неполная программа, хвалить её нельзя
Var RegDone
Var Repair      ; 1 — человек видел диагностику и попросил починить (ключ /REPAIR или «Да» в окне)
Var UninstSha   ; сумма программы удаления: её создаёт сам установщик
Var SizeA
Var CountA
Var Tries
Var NeedInst
Var NeedData

; Проверочная сборка установщика (make-installer.cjs --qa): те же шаги, но отказ можно вызвать ключом. В выпуске этих строк нет.
!macro QA KEY
!ifdef QA
  ClearErrors
  ${GetOptions} $CMDLINE "/QA${KEY}" $0
  ${IfNot} ${Errors}
    !insertmacro QA_${KEY}
  ${EndIf}
!endif
!macroend
!macro QA_lost     ; пропали и отодвинутый exe, и его копия
  Delete "$INSTDIR\update-old\${EXE}"
  Delete "$Slot\program\${EXE}"
  Delete "$Slot\new\${EXE}"
!macroend
!macro QA_swap     ; на месте папки site оказался посторонний файл
  FileOpen $0 "$INSTDIR\site" w
  FileClose $0
!macroend
!macro QA_late     ; отказ в самом конце замены
  StrCpy $Bad "проверочный отказ после замены"
!macroend
; порча одного байта с сохранением размера
!macro FlipByte FILE
  FileOpen $0 "${FILE}" a
  FileSeek $0 100 SET
  FileReadByte $0 $1
  IntOp $1 $1 ^ 255
  FileSeek $0 100 SET
  FileWriteByte $0 $1
  FileClose $0
!macroend
!macro QA_badcopy
  !insertmacro FlipByte "$Slot\new\${EXE}"
!macroend
!macro QA_baddata
  !insertmacro FlipByte "$Slot\data.new\Local Storage\leveldb\000003.log"
!macroend
!macro QA_badonce  ; копия испорчена только в первый раз
  ${If} $Tries == 0
    !insertmacro FlipByte "$Slot\data.new\Local Storage\leveldb\000003.log"
  ${EndIf}
!macroend
!macro QA_badlist  ; список сумм обрезан
  FileOpen $0 "$Slot\new.sha256" a
  FileSeek $0 -8 END
  System::Call 'kernel32::SetEndOfFile(p r0)'
  FileClose $0
!macroend
!macro QA_badnew
  !insertmacro FlipByte "$INSTDIR\update-new\${EXE}"
!macroend
!macro QA_badplaced
  !insertmacro FlipByte "$INSTDIR\site\ilife\index.html"
!macroend
!macro QA_badold   ; отодвинутый файл испорчен: возврат обязан взять его из копии
  !insertmacro FlipByte "$INSTDIR\update-old\${EXE}"
!macroend
!macro QA_badboth  ; испорчены и отодвинутый файл, и копия: возврат невозможен
  !insertmacro FlipByte "$INSTDIR\update-old\${EXE}"
  !insertmacro FlipByte "$Slot\new\${EXE}"
!macroend
!macro QA_nosha    ; Windows не даёт считать SHA-256
  StrCpy $ShaAlg 0
!macroend
; /QAkill=N — процесс исчезает на N-м шаге, как при выключении питания: без уборки и без кода возврата
!ifdef QA
Var QaStep
Var QaKill
Function QaTick
  IntOp $QaStep $QaStep + 1
  ${If} $QaStep == $QaKill
    System::Call 'kernel32::GetCurrentProcess() p .r0'
    System::Call 'kernel32::TerminateProcess(p r0, i 99)'
  ${EndIf}
FunctionEnd
!endif
!macro Tick
!ifdef QA
  Call QaTick
!endif
!macroend

; Всё, что принадлежит программе. Чужие файлы в той же папке установщик не трогает. Состав сверяет make-installer.cjs.
!macro NewItems DO
  !insertmacro ${DO} "${EXE}"
  !insertmacro ${DO} "${EXE}.config"
  !insertmacro ${DO} "Microsoft.Web.WebView2.Core.dll"
  !insertmacro ${DO} "Microsoft.Web.WebView2.WinForms.dll"
  !insertmacro ${DO} "runtimes"
  !insertmacro ${DO} "site"
  !insertmacro ${DO} "icon.ico"
  !insertmacro ${DO} "Uninstall.exe"
!ifdef TEST
  !insertmacro ${DO} "test.flag"
!endif
!macroend
; было в прежних версиях, в новой нет
!macro OldItems DO
  !insertmacro ${DO} "WebView2Loader.dll"
!macroend

!macro Remove PATH
  RMDir /r "${PATH}"
  Delete "${PATH}"
  ${If} ${FileExists} "${PATH}"
    StrCpy $Bad "не удаётся убрать ${PATH}"
  ${EndIf}
!macroend
; антивирус или WebView2 могут секунду держать файл: до десяти попыток
Function MoveNow
  StrCpy $R6 0
  ${Do}
    !insertmacro Tick
    ClearErrors
    Rename "$R4" "$R5"
    !insertmacro Tick
    ${IfNot} ${Errors}
    ${AndIfNot} ${FileExists} "$R4"
    ${AndIf} ${FileExists} "$R5"
      Return
    ${EndIf}
    IntOp $R6 $R6 + 1
    ${If} $R6 >= 10
      StrCpy $Bad "не удаётся переместить $R4"
      Return
    ${EndIf}
    Sleep 300
  ${Loop}
FunctionEnd
!macro Move FROM TO
  StrCpy $R4 "${FROM}"
  StrCpy $R5 "${TO}"
  Call MoveNow
!macroend
; размер и число файлов: папка или один файл; нет такого — «нет»
!macro Measure PATH SIZE COUNT
  StrCpy ${SIZE} "нет"
  StrCpy ${COUNT} "нет"
  ${If} ${FileExists} "${PATH}\*.*"
    ${GetSize} "${PATH}" "/S=0B" ${SIZE} ${COUNT} $0
  ${ElseIf} ${FileExists} "${PATH}"
    ClearErrors
    FileOpen $0 "${PATH}" r
    FileSeek $0 0 END ${SIZE}
    FileClose $0
    StrCpy ${COUNT} 1
    ${If} ${Errors}
      StrCpy ${SIZE} "не читается"
    ${EndIf}
  ${EndIf}
!macroend
!include "sums.nsh"

; ---------- копии: new → program, data.new → data, version.new → version.txt и списки сумм; прежние ждут рядом до конца установки ----------
!macro SlotPut NEW CUR
  ${If} $Bad == ""
  ${AndIf} ${FileExists} "$Slot\${NEW}"
    ${If} ${FileExists} "$Slot\${CUR}"
      !insertmacro Move "$Slot\${CUR}" "$Slot\${CUR}.old"
    ${Else}
      ClearErrors
      FileOpen $0 "$Slot\${CUR}.none" w
      FileClose $0
      !insertmacro Tick
      ${If} ${Errors}
        StrCpy $Bad "не удаётся записать в $Slot"
      ${EndIf}
    ${EndIf}
    ${If} $Bad == ""
      !insertmacro Move "$Slot\${NEW}" "$Slot\${CUR}"
    ${EndIf}
  ${EndIf}
!macroend
!macro SlotBack NEW CUR
  ${If} ${FileExists} "$Slot\${CUR}.old"
  ${OrIf} ${FileExists} "$Slot\${CUR}.none"
    ${If} ${FileExists} "$Slot\${CUR}"
    ${AndIfNot} ${FileExists} "$Slot\${NEW}"
      !insertmacro Move "$Slot\${CUR}" "$Slot\${NEW}"
    ${EndIf}
    ${If} ${FileExists} "$Slot\${CUR}.old"
      !insertmacro Move "$Slot\${CUR}.old" "$Slot\${CUR}"
    ${EndIf}
    Delete "$Slot\${CUR}.none"
  ${EndIf}
!macroend
; DO получает имя новой копии и имя готовой
!macro SlotItems DO
  !insertmacro ${DO} "new" "program"
  !insertmacro ${DO} "new.sha256" "program.sha256"
  !insertmacro ${DO} "data.new" "data"
  !insertmacro ${DO} "data.new.sha256" "data.sha256"
  !insertmacro ${DO} "version.new" "version.txt"
!macroend
Function SlotUndo
  !insertmacro SlotItems SlotBack
FunctionEnd
; копия, которую не успели положить обратно, — не мусор
!macro SlotSave NEW CUR
  ${IfNot} ${FileExists} "$Slot\${CUR}"
  ${AndIf} ${FileExists} "$Slot\${CUR}.old"
    Rename "$Slot\${CUR}.old" "$Slot\${CUR}"
  ${EndIf}
!macroend
!macro SlotDrop NEW CUR
  !insertmacro Remove "$Slot\${NEW}"
  !insertmacro Tick
  !insertmacro Remove "$Slot\${CUR}.old"
  !insertmacro Remove "$Slot\${CUR}.none"
!macroend
Function SlotClean
  !insertmacro SlotItems SlotSave
  !insertmacro SlotItems SlotDrop
FunctionEnd

; копия совпала с суммами оригинала; более ранняя ошибка не затирается
!macro CheckCopy DIR LIST PART SKIP
  ${If} $Bad == ""
    !insertmacro Check "${DIR}" "${LIST}" "${PART}" ${SKIP} "${DIR}"
  ${EndIf}
!macroend

; ---------- замена файлов и возврат ----------
!macro Aside NAME
  ${If} $Bad == ""
  ${AndIf} ${FileExists} "$INSTDIR\${NAME}"
    !insertmacro Move "$INSTDIR\${NAME}" "$INSTDIR\update-old\${NAME}"
  ${EndIf}
!macroend
!macro Place NAME
  ${If} $Bad == ""
    !insertmacro Move "$INSTDIR\update-new\${NAME}" "$INSTDIR\${NAME}"
  ${EndIf}
!macroend
!macro Placed NAME
  ${If} $Bad == ""
  ${AndIf} "${NAME}" != "Uninstall.exe"
    !insertmacro Check "$INSTDIR" "$PLUGINSDIR\setup.sha256" "program\${NAME}" 8 "$INSTDIR\${NAME}"
  ${EndIf}
!macroend
!macro Unplace NAME
  ; метка placing появляется, когда все прежние файлы уже отодвинуты: значит, на месте лежит новый
  ${If} ${FileExists} "$INSTDIR\update-old\placing"
  ${AndIf} ${FileExists} "$INSTDIR\${NAME}"
  ${AndIfNot} ${FileExists} "$INSTDIR\update-new\${NAME}"
    !insertmacro Move "$INSTDIR\${NAME}" "$INSTDIR\update-new\${NAME}"
  ${EndIf}
!macroend
!macro Return NAME
  ${If} ${FileExists} "$INSTDIR\update-old\${NAME}"
    !insertmacro Move "$INSTDIR\update-old\${NAME}" "$INSTDIR\${NAME}"
  ${EndIf}
!macroend
; файл или папка программы совпадает со списком сумм, сделанным до замены; чего не было — того и быть не должно
!macro Intact NAME
  !insertmacro Check "$INSTDIR" "$Slot\new.sha256" "program\${NAME}" 8 "$INSTDIR\${NAME}"
!macroend
!macro Repair NAME
  StrCpy $Bad ""
  !insertmacro Intact "${NAME}"
  ${If} $Bad != ""
    ; копия тоже проверяется: испорченным файлом ничего не чинить
    StrCpy $Bad ""
    !insertmacro Check "$Slot\new" "$Slot\new.sha256" "program\${NAME}" 8 "$Slot\new\${NAME}"
    ${If} $Bad == ""
      RMDir /r "$INSTDIR\${NAME}"
      Delete "$INSTDIR\${NAME}"
      !insertmacro Tick
      ${If} ${FileExists} "$Slot\new\${NAME}"
        CopyFiles /SILENT "$Slot\new\${NAME}" "$INSTDIR"
      ${EndIf}
      !insertmacro Tick
    ${Else}
      DetailPrint "Копия не годится: $Bad"
    ${EndIf}
  ${EndIf}
!macroend
; Возврат прежних файлов. Успехом считается только совпадение SHA-256 каждого файла со списком, сделанным до замены.
Function Undo
  StrCpy $Restored 0
  !insertmacro QA "lost"
  Call SlotUndo
  !insertmacro QA "badold"
  !insertmacro QA "badboth"
  StrCpy $Bad ""
  ${IfNot} ${FileExists} "$INSTDIR\update-old\*.*"
    ; до замены не дошло: файлы программы не трогали
    StrCpy $Restored 1
    Return
  ${EndIf}
  CreateDirectory "$INSTDIR\update-new"
  !insertmacro NewItems Unplace
  !insertmacro NewItems Return
  !insertmacro OldItems Return
  ${If} $HadOld == 0
    ; программы не было: вернуть нужно только пустое место
    ${If} $Bad == ""
      StrCpy $Restored 1
    ${EndIf}
  ${Else}
    StrCpy $Bad ""
    !insertmacro NewItems Intact
    !insertmacro OldItems Intact
    ${If} $Bad != ""
      DetailPrint "Возвращаю файлы из копии: $Bad"
      !insertmacro NewItems Repair
      !insertmacro OldItems Repair
      StrCpy $Bad ""
      !insertmacro NewItems Intact
      !insertmacro OldItems Intact
    ${EndIf}
    ${If} $Bad == ""
    ${AndIf} ${FileExists} "$INSTDIR\${EXE}"
      StrCpy $Restored 1
    ${EndIf}
  ${EndIf}
  ${If} $Restored == 1
    ; остатки не должны попасть в следующую установку
    RMDir /r "$INSTDIR\update-trash"
    !insertmacro Tick
    Rename "$INSTDIR\update-old" "$INSTDIR\update-trash"
    !insertmacro Tick
  ${EndIf}
FunctionEnd
; Диагностика: её читают Hub, iLife и человек. $R9 — код.
!macro Ini KEY VALUE
  WriteINIStr "${DATA}\update-diagnostics.ini" "update" "${KEY}" "${VALUE}"
!macroend
Function Diagnose
  Push $0
  Push $1
  Push $2
  Push $Bad
  Push $R7
  CreateDirectory "${DATA}"
  ${IfNot} ${FileExists} "${DATA}\update-diagnostics.ini"
    ClearErrors
    FileOpen $0 "${DATA}\update-diagnostics.ini" w     ; с меткой UTF-16 русские буквы не теряются
    ${IfNot} ${Errors}
      FileWriteUTF16LE /BOM $0 "[update]$\r$\n"
      FileClose $0
    ${EndIf}
  ${EndIf}
  !insertmacro Ini "code" "$R9"
  !insertmacro Ini "installer" "${VERSION}"
  !insertmacro Ini "installed" "$OldVer"
  !insertmacro Ini "folder" "$INSTDIR"
  !insertmacro Ini "copies" "$Slot"
  !insertmacro Ini "reason" "$R8"
  !insertmacro Ini "detail" "$Bad"
  ${GetTime} "" "L" $0 $1 $2 $R4 $R5 $R6 $R7
  !insertmacro Ini "time" "$2-$1-$0 $R5:$R6:$R7"
  ${DriveSpace} "$INSTDIR" "/D=F /S=M" $0
  !insertmacro Ini "freeMB" "$0"
  ${If} $R9 == 5
    ; что уцелело: по SHA-256, а не по наличию
    StrCpy $0 "missing"
    ${If} ${FileExists} "$Slot\new.sha256"
      StrCpy $Bad ""
      !insertmacro Check "$Slot\new" "$Slot\new.sha256" "program" 8 "$Slot\new"
      StrCpy $0 "ok"
      ${If} $Bad != ""
        StrCpy $0 "damaged"
      ${EndIf}
    ${EndIf}
    !insertmacro Ini "copyProgram" "$0"
    StrCpy $0 "missing"
    ${If} ${FileExists} "$Slot\data.new.sha256"
      StrCpy $Bad ""
      !insertmacro Check "$Slot\data.new" "$Slot\data.new.sha256" "data" 5 "$Slot\data.new"
      StrCpy $0 "ok"
      ${If} $Bad != ""
        StrCpy $0 "damaged"
      ${EndIf}
    ${EndIf}
    !insertmacro Ini "copyData" "$0"
    !insertmacro Ini "next" "repair"
  ${Else}
    DeleteINIStr "${DATA}\update-diagnostics.ini" "update" "copyProgram"
    DeleteINIStr "${DATA}\update-diagnostics.ini" "update" "copyData"
    !insertmacro Ini "next" "retry"
  ${EndIf}
  FlushINI "${DATA}\update-diagnostics.ini"
  Pop $R7
  Pop $Bad
  Pop $2
  Pop $1
  Pop $0
FunctionEnd
Function CleanDir
  !insertmacro Remove "$INSTDIR\update-new"
  !insertmacro Remove "$INSTDIR\update-trash"
FunctionEnd
; $R8 — что случилось. Возвращает прежнюю версию и выходит с кодом 4 или 5.
Function GiveUp
  DetailPrint "$R8"
  Call Undo
  ${If} $Restored != 1
  ${OrIf} $Broken == 1
    DetailPrint "Не возвращено: $Bad"
    ; метка: следующий запуск поставит новую версию начисто
    FileOpen $0 "$INSTDIR\update-broken" w
    FileClose $0
    StrCpy $R9 5
    Call Diagnose
    SetErrorLevel 5
    MessageBox MB_OK|MB_ICONSTOP "$R8$\r$\n$\r$\nПрежнюю версию вернуть не удалось, iLife может не запускаться. Записи не изменены.$\r$\n$\r$\nСам установщик больше ничего не повторяет. Освободите место на диске, закройте другие программы и запустите его ещё раз: он покажет, что случилось, и предложит починить.$\r$\n$\r$\nКопии: $Slot$\r$\nЧто случилось: ${DATA}\update-diagnostics.ini" /SD IDOK
    Quit
  ${EndIf}
  ${If} $HadOld == 1
    ${If} $RegDone == 1
      WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "$OldVer"
    ${EndIf}
    StrCpy $R7 "Прежняя версия $OldVer на месте, её файлы проверены по SHA-256. Записи не изменены."
    ${IfNot} ${FileExists} "$INSTDIR\update-trash\*.*"
      StrCpy $R7 "Прежняя версия $OldVer на месте, замена её файлов не начиналась. Записи не изменены."
    ${EndIf}
  ${Else}
    ; номер мог остаться и от прошлой прерванной установки; запись о программе в другой папке не трогается
    ReadRegStr $0 HKCU "${REGKEY}" "InstallLocation"
    ${If} $RegDone == 1
    ${OrIf} $0 == $INSTDIR
      DeleteRegKey HKCU "${REGKEY}"
      DeleteRegKey HKCU "Software\${APPKEY}"
    ${EndIf}
    StrCpy $R7 "iLife не установлена. Записи, если они были, не изменены."
  ${EndIf}
  StrCpy $R9 4
  Call Diagnose
  Call CleanDir
  Call SlotClean
  RMDir "$INSTDIR"
  SetErrorLevel 4
  MessageBox MB_OK|MB_ICONSTOP "$R8$\r$\n$\r$\n$R7" /SD IDOK
  Quit
FunctionEnd
; копия не получилась: замена ещё не начиналась
Function NoBackup
  DetailPrint "$R8 $Bad"
  StrCpy $R9 3
  ${If} $Broken == 1
    StrCpy $R9 5
  ${EndIf}
  Call Diagnose
  StrCpy $Bad ""
  Call SlotUndo
  ${If} $Bad != ""
    ; новая копия не записана, а старую не удалось положить обратно: не удалять ничего и сказать, где она
    SetErrorLevel 3
    MessageBox MB_OK|MB_ICONSTOP "$R8$\r$\n$\r$\nОбновление не начато: программа и записи не изменены. Прежние копии остались здесь под другими именами: $Slot" /SD IDOK
    Quit
  ${EndIf}
  Call SlotClean
  RMDir /r "$INSTDIR\update-old"
  Call CleanDir
  RMDir "$INSTDIR"
  ${If} $Broken == 1
    SetErrorLevel 5
    MessageBox MB_OK|MB_ICONSTOP "$R8 Возможно, на диске мало места.$\r$\n$\r$\nУстановка не начата. iLife осталась неполной с прошлого раза и может не запускаться. Записи не изменены. Освободите место и запустите установщик ещё раз." /SD IDOK
    Quit
  ${EndIf}
  SetErrorLevel 3
  MessageBox MB_OK|MB_ICONSTOP "$R8 Возможно, на диске мало места.$\r$\n$\r$\nОбновление не начато: программа и записи не изменены. Освободите место и запустите установщик ещё раз." /SD IDOK
  Quit
FunctionEnd
; Установщик прервал себя сам: при распаковке отказала запись. Прежние файлы к этому времени не тронуты.
Function .onInstFailed
  SetOutPath "$TEMP"
  ${IfNot} ${FileExists} "$INSTDIR\update-old\*.*"
    Call SlotClean
    Call CleanDir
    RMDir "$INSTDIR"
    ${If} $Broken == 1
      SetErrorLevel 5
    ${Else}
      SetErrorLevel 4
    ${EndIf}
  ${EndIf}
FunctionEnd

!macro CopyRecords FROM
  ${If} ${FileExists} "${FROM}\*.*"
    ClearErrors
    CopyFiles /SILENT "${FROM}" "$Slot\data.new"
    ${If} ${Errors}
      StrCpy $Bad "не скопировано: ${FROM}"
    ${EndIf}
  ${EndIf}
!macroend
!define RECORDS "${DATA}\WebView2\EBWebView\Default"

; мегабайты с запасом; пустая папка — 1
!macro AddMB PATH VAR
  ${If} ${FileExists} "${PATH}\*.*"
    ${GetSize} "${PATH}" "/S=0M" $1 $2 $3
    IntOp ${VAR} ${VAR} + $1
    IntOp ${VAR} ${VAR} + 1
  ${EndIf}
!macroend
!macro NeedSpace PATH MB
  ClearErrors
  ${DriveSpace} "${PATH}" "/D=F /S=M" $1
  ${IfNot} ${Errors}
  ${AndIf} $1 != ""
  ${AndIf} $1 < ${MB}
    StrCpy $R8 "На диске мало места: нужно ${MB} МБ, свободно $1 МБ."
    Call GiveUp
  ${EndIf}
!macroend

!macro CloseAppBody UN
  StrCpy $3 0
  ${If} ${FileExists} "$INSTDIR\${EXE}"
    ${Do}
      ClearErrors
      FileOpen $0 "$INSTDIR\${EXE}" a
      ${IfNot} ${Errors}
        FileClose $0
        ${Break}
      ${EndIf}
      ${If} $3 == 0
        ; 2.99 и новее умеют закрываться по просьбе; прежняя версия на неё просто покажет окно
        Exec '"$INSTDIR\${EXE}" --shutdown'
      ${EndIf}
      IntOp $3 $3 + 1
      Sleep 700
      ${If} $3 > 12
        MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Закройте iLife: значок в трее, пункт «Выйти». Затем нажмите «Повтор»." /SD IDCANCEL IDRETRY again
        SetErrorLevel 2
        Quit
        again:
        StrCpy $3 1
      ${EndIf}
    ${Loop}
  ${EndIf}
!macroend
Function CloseApp
  !insertmacro CloseAppBody ""
FunctionEnd
Function un.CloseApp
  !insertmacro CloseAppBody "un."
FunctionEnd

; Выход без единого изменения в программе, копиях и записях.
Function Stop
  StrCpy $R9 3
  StrCpy $R7 "Обновление не начато: программа и записи не изменены."
  ${If} $Broken == 1
    StrCpy $R9 5
    StrCpy $R7 "iLife осталась неполной и может не запускаться. Записи не изменены.$\r$\n$\r$\nЧто случилось: ${DATA}\update-diagnostics.ini"
  ${EndIf}
  Call Diagnose
  SetErrorLevel $R9
  MessageBox MB_OK|MB_ICONSTOP "$R8$\r$\n$\r$\n$R7" /SD IDOK
  Quit
FunctionEnd
; Тихий запуск без /REPAIR здесь заканчивается кодом 5. В окне человек видит причину и решает сам; ответ по умолчанию — «Нет».
Function AskRepair
  ${If} $Repair == 1
    Return
  ${EndIf}
  ReadINIStr $0 "${DATA}\update-diagnostics.ini" "update" "reason"
  ReadINIStr $1 "${DATA}\update-diagnostics.ini" "update" "detail"
  ${If} ${Silent}
    ${If} $0 != ""        ; причина прошлого сбоя уже записана: не затирать
      SetErrorLevel 5
      Quit
    ${EndIf}
    Call Stop
  ${EndIf}
  ${DriveSpace} "$INSTDIR" "/D=F /S=M" $2
  MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "$R8$\r$\n$\r$\nПричина: $0 $1$\r$\nСвободно на диске: $2 МБ. Копии: ${DATA}$\r$\n$\r$\nПочинить сейчас? Установщик вернёт прежнюю версию из проверенной копии, а если это невозможно — поставит ${VERSION} начисто. Записи не изменятся." /SD IDNO IDYES repair
  StrCpy $R8 "Починка отменена."
  Call Stop
  repair:
  StrCpy $Repair 1
FunctionEnd

Section "${APPNAME}" SecMain
  SectionIn RO
  StrCpy $HadOld 0
  StrCpy $RegDone 0
  StrCpy $Broken 0
  StrCpy $Slot "${DATA}\previous"
  ; закрыта ли программа именно в этой папке: открытый exe нельзя открыть на запись
  Call CloseApp
  ; любой неожиданный выход дальше — «не установлено», а не «готово»
  SetErrorLevel 4
  StrCpy $OldVer ""

  ; ---------- 0. чем проверять и не чинить ли ----------
  ; копии прерванной установки лежат там, где есть незаконченная
  ${If} ${FileExists} "${DATA}\reinstall\new\*.*"
  ${OrIf} ${FileExists} "${DATA}\reinstall\program.old\*.*"
  ${OrIf} ${FileExists} "${DATA}\reinstall\program.none"
    StrCpy $Slot "${DATA}\reinstall"
  ${EndIf}
  Call ShaOpen
  !insertmacro QA "nosha"
  ${If} $ShaAlg == 0
    StrCpy $R8 "Windows не смогла посчитать SHA-256, поэтому целостность копии проверить нельзя."
    ${If} ${FileExists} "$INSTDIR\update-old\*.*"
    ${OrIf} ${FileExists} "$INSTDIR\update-broken"
      StrCpy $Broken 1
    ${EndIf}
    Call Stop
  ${EndIf}
  ; Прошлый раз кончился кодом 5. Молча пробовать снова нельзя: сначала диагностика, затем решение человека.
  ${If} ${FileExists} "$INSTDIR\update-broken"
    StrCpy $Broken 1
    StrCpy $R8 "Прошлая установка не закончилась, и прежнюю версию вернуть не удалось."
    Call AskRepair
  ${EndIf}

  ; ---------- 1. прошлая установка прервалась на середине (например, выключился свет) ----------
  ${If} ${FileExists} "$INSTDIR\update-old\*.*"
    DetailPrint "Возвращаю версию после прерванной установки"
    ${If} ${FileExists} "$INSTDIR\update-old\had-old"
      StrCpy $HadOld 1
    ${EndIf}
    Call Undo
    ${If} $Restored == 1
      Delete "$INSTDIR\update-broken"
    ${Else}
      ; вернуть прежнюю нечем. Ставить начисто — только с согласия человека: остатки и копии до этого не трогаются
      StrCpy $Broken 1
      ${If} $Repair != 1
        DetailPrint "Не возвращено: $Bad"
        FileOpen $0 "$INSTDIR\update-broken" w
        FileClose $0
        StrCpy $R8 "Прошлая установка прервалась, и прежнюю версию вернуть не удалось: $Bad."
        StrCpy $R9 5
        Call Diagnose
        Call AskRepair
      ${EndIf}
      StrCpy $Bad ""
      !insertmacro Remove "$INSTDIR\update-trash"
      !insertmacro Move "$INSTDIR\update-old" "$INSTDIR\update-trash"
      ${If} $Bad != ""
        StrCpy $R8 "Не удаётся убрать остатки прошлой установки: $Bad."
        Call GiveUp
      ${EndIf}
    ${EndIf}
  ${EndIf}
  ${If} ${FileExists} "$INSTDIR\update-broken"
    StrCpy $Broken 1
  ${EndIf}
  StrCpy $HadOld 0

  ; ---------- 2. что стоит сейчас ----------
  StrCpy $OldVer ""
  ${If} ${FileExists} "$INSTDIR\${EXE}"
    StrCpy $HadOld 1
    ; номер — из самого файла: запись в реестре могла остаться от прерванной установки
    ReadRegStr $OldVer HKCU "${REGKEY}" "DisplayVersion"
    ClearErrors
    GetDLLVersion "$INSTDIR\${EXE}" $0 $1
    ${IfNot} ${Errors}
      IntOp $2 $0 / 0x10000
      IntOp $3 $0 & 0xFFFF
      IntOp $4 $1 / 0x10000
      StrCpy $5 "$2.$3.$4"
      StrLen $6 $5
      StrCpy $7 $OldVer $6
      ${If} $7 != $5
        StrCpy $OldVer $5
        WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "$OldVer"
      ${EndIf}
    ${EndIf}
    ${If} $OldVer == ""
      StrCpy $OldVer "old"
    ${EndIf}
  ${EndIf}
  ; Та же версия: копии в reinstall, чтобы не потерять в previous версию, к которой можно вернуться.
  StrCpy $Slot "${DATA}\previous"
  ${If} $HadOld == 0
  ${OrIf} $Broken == 1
  ${OrIf} $OldVer == "${VERSION}"
    StrCpy $Slot "${DATA}\reinstall"
  ${EndIf}
  ; Возврат не удался, а копия цела: сохранить её как прежнюю версию, к ней можно вернуться потом
  ${If} $Slot == "${DATA}\reinstall"
  ${AndIf} $OldVer != "${VERSION}"
  ${AndIf} ${FileExists} "${DATA}\previous\new\${EXE}"
  ${AndIf} ${FileExists} "${DATA}\previous\version.new"
    StrCpy $Bad ""
    !insertmacro Check "${DATA}\previous\new" "${DATA}\previous\new.sha256" "program" 8 "${DATA}\previous\new"
    ${If} $Bad == ""
    !insertmacro Remove "${DATA}\previous\program"
    !insertmacro Move "${DATA}\previous\new" "${DATA}\previous\program"
    !insertmacro Remove "${DATA}\previous\program.sha256"
    !insertmacro Move "${DATA}\previous\new.sha256" "${DATA}\previous\program.sha256"
    !insertmacro Remove "${DATA}\previous\version.txt"
    !insertmacro Move "${DATA}\previous\version.new" "${DATA}\previous\version.txt"
    ${EndIf}
  ${EndIf}
  StrCpy $Bad ""
  Call CleanDir
  ${If} $Bad != ""
    StrCpy $R8 "Не удаётся подготовить папку установки: $Bad."
    Call GiveUp
  ${EndIf}
  Call SlotClean
  ${If} $Bad != ""
    StrCpy $R8 "Не удалось подготовить место для копии."
    Call NoBackup
  ${EndIf}
  ; питание могло пропасть во время последней уборки: остатки лежат в другой папке копий
  ${If} $Broken != 1
  ${AndIf} $Slot == "${DATA}\reinstall"
    StrCpy $Slot "${DATA}\previous"
    Call SlotClean
    StrCpy $Slot "${DATA}\reinstall"
    StrCpy $Bad ""
  ${EndIf}
  ClearErrors
  CreateDirectory "$INSTDIR"
  ${If} ${Errors}
    StrCpy $R8 "Не удаётся создать папку $INSTDIR."
    Call GiveUp
  ${EndIf}

  ; ---------- 3. хватит ли места ----------
  StrCpy $NeedInst ${NEWMB}
  StrCpy $NeedData ${NEWMB}   ; установщик распаковывает себя во временную папку, обычно она на том же диске
  ${If} $HadOld == 1
    !insertmacro AddMB "$INSTDIR" $NeedData
  ${EndIf}
  !insertmacro AddMB "${RECORDS}\Local Storage" $NeedData
  !insertmacro AddMB "${RECORDS}\IndexedDB" $NeedData
  ${GetRoot} "$INSTDIR" $4
  ${GetRoot} "$LOCALAPPDATA" $5
  ${If} $4 == $5
    IntOp $NeedInst $NeedInst + $NeedData
  ${EndIf}
!ifdef QA
  ClearErrors   ; без предварительной проверки места: диск кончается посреди записи
  ${GetOptions} $CMDLINE "/QAnospace" $0
  ${If} ${Errors}
!endif
  !insertmacro NeedSpace "$INSTDIR" $NeedInst
  !insertmacro NeedSpace "$LOCALAPPDATA" $NeedData
!ifdef QA
  ${EndIf}
!endif

  ; ---------- 4. копии: программа и записи, при любой установке поверх ----------
  ${If} $HadOld == 1
    DetailPrint "Сохраняю версию $OldVer"
    StrCpy $Bad ""
    CreateDirectory "$Slot\new"
    ; сначала суммы самих файлов, потом копия, потом сверка копии с суммами
    !insertmacro SumsBegin "$Slot\new.sha256"
    !insertmacro SumsAdd "$INSTDIR" "program"
    !insertmacro SumsEnd
    !insertmacro Tick
    ClearErrors
    CopyFiles /SILENT "$INSTDIR\*.*" "$Slot\new"
    ${If} ${Errors}
      StrCpy $Bad "программа не скопирована"
    ${EndIf}
    !insertmacro Tick
    !insertmacro QA "badcopy"
    !insertmacro QA "badlist"
    !insertmacro CheckCopy "$Slot\new" "$Slot\new.sha256" "program" 8
    ClearErrors
    FileOpen $0 "$Slot\version.new" w
    FileWrite $0 "$OldVer"
    FileClose $0
    ${If} ${Errors}
      StrCpy $Bad "номер версии не записан"
    ${EndIf}
    ${If} $Bad != ""
      StrCpy $R8 "Не удалось сохранить прежнюю версию."
      Call NoBackup
    ${EndIf}
  ${EndIf}
  ${If} ${FileExists} "${RECORDS}\Local Storage\*.*"
  ${OrIf} ${FileExists} "${RECORDS}\IndexedDB\*.*"
    DetailPrint "Копирую и сверяю записи"
    ; окно закрыто, но WebView2 может ещё пару секунд держать файлы
    StrCpy $Tries 0
    ${Do}
      StrCpy $Bad ""
      !insertmacro Remove "$Slot\data.new"
      CreateDirectory "$Slot\data.new"
      !insertmacro SumsBegin "$Slot\data.new.sha256"
      !insertmacro SumsAdd "${RECORDS}\Local Storage" "data\Local Storage"
      !insertmacro SumsAdd "${RECORDS}\IndexedDB" "data\IndexedDB"
      !insertmacro SumsEnd
      !insertmacro Tick
      ${If} $Bad == ""
        !insertmacro CopyRecords "${RECORDS}\Local Storage"
        !insertmacro CopyRecords "${RECORDS}\IndexedDB"
      ${EndIf}
      !insertmacro Tick
      !insertmacro QA "baddata"
      !insertmacro QA "badonce"
      !insertmacro CheckCopy "$Slot\data.new" "$Slot\data.new.sha256" "data" 5
      IntOp $Tries $Tries + 1
      ${If} $Bad == ""
      ${OrIf} $Tries >= 6
        ${Break}
      ${EndIf}
      Sleep 1500
    ${Loop}
    ${If} $Bad != ""
      StrCpy $R8 "Не удалось сохранить копию записей."
      Call NoBackup
    ${EndIf}
  ${EndIf}

  ; ---------- 5. новая версия во временной папке рядом (тот же диск: замена — это переименование) ----------
  DetailPrint "Готовлю iLife ${VERSION}"
  StrCpy $Bad ""
  SetOverwrite try
  ClearErrors
  SetOutPath "$INSTDIR\update-new"
  File /r "${SRC}\*.*"
  File "build\icon.ico"
  ${If} ${Errors}
    StrCpy $Bad "не все файлы записаны"
  ${EndIf}
  SetOutPath "$PLUGINSDIR"   ; иначе папку нельзя переименовать
  File "/oname=setup.sha256" "${SUMS}"
  !insertmacro Tick
  !insertmacro QA "badnew"
  !insertmacro CheckCopy "$INSTDIR\update-new" "$PLUGINSDIR\setup.sha256" "program" 8
  ClearErrors
  WriteUninstaller "$INSTDIR\update-new\Uninstall.exe"
  ${If} ${Errors}
  ${OrIfNot} ${FileExists} "$INSTDIR\update-new\Uninstall.exe"
  ${OrIfNot} ${FileExists} "$INSTDIR\update-new\${EXE}"
  ${OrIfNot} ${FileExists} "$INSTDIR\update-new\site\ilife\index.html"
    StrCpy $Bad "нет обязательных файлов"
  ${EndIf}
  Push "$INSTDIR\update-new\Uninstall.exe"
  Call FileSha
  Pop $UninstSha
  ${If} $UninstSha == ""
    StrCpy $Bad "не читается Uninstall.exe"
  ${EndIf}
  !insertmacro Tick
  ${If} $Bad != ""
    StrCpy $R8 "Новая версия подготовлена не полностью: $Bad."
    Call GiveUp
  ${EndIf}

  ; ---------- 6. замена. До строки «готово» каждый шаг обратим ----------
  ClearErrors
  CreateDirectory "$INSTDIR\update-old"
  !insertmacro Tick
  ${If} $HadOld == 1
    FileOpen $0 "$INSTDIR\update-old\had-old" w
    FileClose $0
  ${EndIf}
  ${If} ${Errors}
    StrCpy $R8 "Не удаётся записать в папку установки."
    Call GiveUp
  ${EndIf}
  !insertmacro Tick
  !insertmacro SlotItems SlotPut
  ${If} $Bad != ""
    StrCpy $R8 "Не удалось сохранить копию."
    Call NoBackup
  ${EndIf}
  !insertmacro NewItems Aside
  !insertmacro OldItems Aside
  ${If} $Bad == ""
    ClearErrors
    FileOpen $0 "$INSTDIR\update-old\placing" w
    FileClose $0
    ${If} ${Errors}
      StrCpy $Bad "нет записи в папку установки"
    ${EndIf}
  ${EndIf}
  !insertmacro Tick
  !insertmacro QA "swap"
  !insertmacro NewItems Place
  !insertmacro QA "badplaced"
  ; на месте лежит именно то, что было в установщике
  !insertmacro NewItems Placed
  ${If} $Bad == ""
    Push "$INSTDIR\Uninstall.exe"
    Call FileSha
    Pop $0
    ${If} $0 != $UninstSha
      StrCpy $Bad "SHA-256 не совпал: Uninstall.exe"
    ${EndIf}
  ${EndIf}
  !insertmacro QA "late"
  ${If} $Bad == ""
    StrCpy $RegDone 1
    ClearErrors
    WriteRegStr HKCU "Software\${APPKEY}" "InstallDir" "$INSTDIR"
    WriteRegStr HKCU "${REGKEY}" "DisplayName" "${APPNAME}"
    WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${VERSION}"
    WriteRegStr HKCU "${REGKEY}" "Publisher" "Drakkkkon"
    WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
    WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\icon.ico"
    WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
    WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
    WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
    ReadRegStr $0 HKCU "${REGKEY}" "DisplayVersion"
    ${If} ${Errors}
    ${OrIf} $0 != "${VERSION}"
      StrCpy $Bad "не записан реестр"
    ${EndIf}
  ${EndIf}
  !insertmacro Tick
  ${If} $Bad == ""
    ; готово: одно переименование отделяет «можно вернуть» от «установлено»
    !insertmacro Move "$INSTDIR\update-old" "$INSTDIR\update-trash"
  ${EndIf}
  ${If} $Bad != ""
    StrCpy $R8 "Файлы не удалось заменить: $Bad."
    Call GiveUp
  ${EndIf}
  SetErrorLevel 0
  Delete "$INSTDIR\update-broken"
  Delete "${DATA}\update-diagnostics.ini"

  ; ---------- 7. уборка и ярлыки: сбой здесь на работу iLife не влияет ----------
  Call CleanDir
  Call SlotClean
  ${If} $Broken == 1
    StrCpy $Slot "${DATA}\previous"
    Call SlotClean
  ${EndIf}
  ; сборка 2.99.2 записывала автозапуск под неверным именем
  StrCpy $9 "{RUNNAME}"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "$$$9"
  CreateDirectory "$SMPROGRAMS\${APPNAME}"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\${APPNAME}.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\icon.ico"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\Удалить ${APPNAME}.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\${APPNAME}.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\icon.ico"
  ; нужен ли WebView2: в Windows 11 и свежей Windows 10 он есть; если нет — предложить скачать
  ReadRegStr $0 HKLM "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${If} $0 == ""
    ReadRegStr $0 HKCU "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${EndIf}
  ${If} $0 == ""
    ${IfNot} ${Silent}
      MessageBox MB_YESNO|MB_ICONINFORMATION "Для iLife нужен бесплатный компонент Microsoft Edge WebView2, на этом компьютере его не нашли.$\r$\n$\r$\nОткрыть страницу загрузки?" IDNO +2
      ExecShell "open" "https://developer.microsoft.com/microsoft-edge/webview2/#download"
    ${EndIf}
  ${EndIf}
SectionEnd

!ifdef TEST
Section /o "Автозапуск вместе с Windows" SecAutoStart
!else
Section "Автозапуск вместе с Windows" SecAutoStart
!endif
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${RUNNAME}" '"$INSTDIR\${EXE}" --background'
SectionEnd

Function .onInit
  StrCpy $Repair 0
  ClearErrors
  ${GetOptions} $CMDLINE "/REPAIR" $0
  ${IfNot} ${Errors}
    StrCpy $Repair 1
  ${EndIf}
!ifdef QA
  StrCpy $QaStep 0
  ${GetOptions} $CMDLINE "/QAkill=" $QaKill
!endif
  ; При обновлении сохраняем прежний выбор автозапуска.
  ReadRegStr $0 HKCU "Software\${APPKEY}" "InstallDir"
  ${If} $0 != ""
    ReadRegStr $1 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${RUNNAME}"
    ${If} $1 == ""
      SectionSetFlags ${SecAutoStart} 0
    ${EndIf}
  ${EndIf}
FunctionEnd

Section "Uninstall"
  Call un.CloseApp
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${RUNNAME}"
  Delete "$DESKTOP\${APPNAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APPNAME}"
  Delete "$INSTDIR\iLifeLite.exe"
  Delete "$INSTDIR\iLifeLite.exe.config"
  Delete "$INSTDIR\Microsoft.Web.WebView2.Core.dll"
  Delete "$INSTDIR\Microsoft.Web.WebView2.WinForms.dll"
  Delete "$INSTDIR\WebView2Loader.dll"
  Delete "$INSTDIR\icon.ico"
  RMDir /r "$INSTDIR\site"
  RMDir /r "$INSTDIR\update-new"
  RMDir /r "$INSTDIR\update-old"
  RMDir /r "$INSTDIR\update-trash"
  Delete "$INSTDIR\update-broken"
!ifdef TEST
  Delete "$INSTDIR\test.flag"
  Delete "$INSTDIR\ПРОЧТИ_ПЕРЕД_ЗАПУСКОМ.txt"
!endif
  RMDir /r "${DATA}\previous\program"
  RMDir /r "${DATA}\previous\new"
  Delete "${DATA}\previous\program.sha256"
  Delete "${DATA}\previous\new.sha256"
  Delete "${DATA}\reinstall\program.sha256"
  Delete "${DATA}\reinstall\new.sha256"
  RMDir /r "${DATA}\reinstall\program"
  RMDir /r "${DATA}\reinstall\new"
!ifdef TEST
  ; только у проверочной программы: её записи лежат отдельно от настоящих. Без ответа (тихое удаление) остаются на месте
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Удалить и записи проверочной iLife 3.0?$\r$\n$\r$\nЗаписи обычной iLife лежат в другой папке и не затрагиваются." /SD IDNO IDNO keepdata
  RMDir /r "$LOCALAPPDATA\iLife 3.0 Test"
  keepdata:
!endif
  RMDir /r "$INSTDIR\runtimes"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${REGKEY}"
  DeleteRegKey HKCU "Software\${APPKEY}"
SectionEnd
