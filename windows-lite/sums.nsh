; =====================================================================================================
; SHA-256 для установщика iLife. Своей криптографии здесь нет: сумму считает сама Windows (CNG, bcrypt.dll),
; а вызывает её модуль System, который входит в состав NSIS. Сторонних библиотек в установщике нет.
; Список сумм — текст UTF-16: строки «<64 знака> *<раздел>\<путь>», последняя строка «#end <число строк>».
; Нет последней строки или число не сошлось — список обрезан, и копия считается непроверенной.
; =====================================================================================================
!define SHA_BUF 1048576
Var ShaAlg      ; 0 — Windows не дала считать SHA-256
Var ShaBuf
Var SumsFile
Var SumsCount
Var CheckN      ; сколько файлов из списка сошлось по имени

; путь на стеке → 64 знака или пусто, если файл не прочитан
Function FileSha
  Exch $0
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  StrCpy $5 ""
  ${If} $ShaAlg != 0
    ; чужое чтение не мешает, чужая запись — отказ: сумма меняющегося файла ничего не доказывает
    System::Call 'kernel32::CreateFileW(w r0, i 0x80000000, i 5, p 0, i 3, i 0x08000000, p 0) p .r1'
    ${If} $1 != -1
    ${AndIf} $1 != 0
      System::Call 'bcrypt::BCryptCreateHash(p $ShaAlg, *p .r2, p 0, i 0, p 0, i 0, i 0) i .r4'
      ${If} $4 == 0
        ${Do}
          System::Call 'kernel32::ReadFile(p r1, p $ShaBuf, i ${SHA_BUF}, *i .r3, p 0) i .r4'
          ${If} $4 == 0
          ${OrIf} $4 == "error"
            StrCpy $4 "не читается"
            ${Break}
          ${EndIf}
          ${If} $3 == 0
            StrCpy $4 0
            ${Break}
          ${EndIf}
          System::Call 'bcrypt::BCryptHashData(p r2, p $ShaBuf, i r3, i 0) i .r4'
          ${If} $4 != 0
            ${Break}
          ${EndIf}
        ${Loop}
        ${If} $4 == 0
          System::Call 'bcrypt::BCryptFinishHash(p r2, p $ShaBuf, i 32, i 0) i .r4'
          ${If} $4 == 0
            System::Call 'crypt32::CryptBinaryToStringW(p $ShaBuf, i 32, i 0x4000000C, w .r5, *i 1024) i .r4'
            StrLen $3 $5
            ${If} $3 != 64
              StrCpy $5 ""
            ${EndIf}
          ${EndIf}
        ${EndIf}
        System::Call 'bcrypt::BCryptDestroyHash(p r2)'
      ${EndIf}
      System::Call 'kernel32::CloseHandle(p r1)'
    ${EndIf}
  ${EndIf}
  StrCpy $0 $5
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  Exch $0
FunctionEnd

; Готовит SHA-256 и сверяет его с известным примером («abc» из FIPS 180-4). Не сошлось — $ShaAlg = 0.
Function ShaOpen
  Push $0
  Push $1
  StrCpy $ShaAlg 0
  System::Alloc ${SHA_BUF}
  Pop $ShaBuf
  System::Call 'bcrypt::BCryptOpenAlgorithmProvider(*p .r0, w "SHA256", p 0, i 0) i .r1'
  ${If} $1 == 0
  ${AndIf} $ShaBuf != 0
    StrCpy $ShaAlg $0
    InitPluginsDir
    FileOpen $0 "$PLUGINSDIR\abc" w
    FileWrite $0 "abc"
    FileClose $0
    Push "$PLUGINSDIR\abc"
    Call FileSha
    Pop $0
    ${If} $0 != "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
      StrCpy $ShaAlg 0
    ${EndIf}
  ${EndIf}
  Pop $1
  Pop $0
FunctionEnd

; Путь на стеке → none (точно нет), dir, file или denied: есть или может быть, но Windows не даёт посмотреть. «Не вижу» и «нет» — разные вещи.
Function PathKind
  Exch $0
  Push $1
  StrLen $1 $0
  ${If} $1 >= 259
    StrCpy $0 "denied"      ; длиннее, чем умеют обычные функции Windows
  ${Else}
    System::Call 'kernel32::GetFileAttributesW(w r0) i .r1 ?e'
    Pop $0
    ${If} $1 == -1
      ${If} $0 == 2
      ${OrIf} $0 == 3
        StrCpy $0 "none"
      ${Else}
        StrCpy $0 "denied"
      ${EndIf}
    ${Else}
      IntOp $1 $1 & 0x10
      StrCpy $0 "file"
      ${If} $1 != 0
        StrCpy $0 "dir"
      ${EndIf}
    ${EndIf}
  ${EndIf}
  Pop $1
  Exch $0
FunctionEnd

; Обход папки: $R0 — папка, $R1 — её имя в списке. $SumsMode: sum — строки в открытый $SumsFile, count — только число файлов в $SumsCount.
; FindFirst и FindNext из NSIS не отличают конец списка от ошибки чтения, поэтому функции Windows вызываются прямо:
; любое окончание, кроме «файлов больше нет», — отказ. Ссылки (symlink, junction) не обходятся: за ними чужая папка.
Var SumsMode
Function SumsDir
  Push $R2      ; поиск
  Push $R3      ; имя
  Push $R4      ; WIN32_FIND_DATAW
  Push $0
  Push $1
  Push $2
  System::Alloc 592
  Pop $R4
  System::Call 'kernel32::FindFirstFileW(w "$R0\*", p R4) p .R2 ?e'
  Pop $0
  ${If} $R2 == -1
    StrCpy $Bad "не читается папка $R0 (ошибка Windows $0)"
  ${Else}
    ${Do}
      System::Call '*$R4(i .r1, &v32, i .r2, i, &w260 .R3)'
      ${If} $R3 != "."
      ${AndIf} $R3 != ".."
        IntOp $0 $1 & 0x400
        ${If} $0 != 0
          IntOp $0 $2 & 0x20000000     ; ссылка на другое место, а не сжатие или облачный файл
        ${EndIf}
        ${If} $0 != 0
          StrCpy $Bad "внутри папки есть ссылка на другое место: $R0\$R3"
        ${Else}
          IntOp $0 $1 & 0x10
          ${If} $0 != 0
            Push $R0
            Push $R1
            StrCpy $R0 "$R0\$R3"
            StrCpy $R1 "$R1\$R3"
            Call SumsDir
            Pop $R1
            Pop $R0
          ${Else}
            ${If} $SumsMode != "count"
              Push "$R0\$R3"
              Call FileSha
              Pop $0
              ${If} $0 == ""
                StrCpy $Bad "не читается $R0\$R3"
              ${EndIf}
              ClearErrors
              FileWriteUTF16LE $SumsFile "$0 *$R1\$R3$\r$\n"
              ${If} ${Errors}
                StrCpy $Bad "не записан список сумм"
              ${EndIf}
            ${EndIf}
            IntOp $SumsCount $SumsCount + 1
          ${EndIf}
        ${EndIf}
      ${EndIf}
      System::Call 'kernel32::FindNextFileW(p R2, p R4) i .r1 ?e'
      Pop $0
!ifdef QA
      IntOp $QaWalk $QaWalk - 1
      ${If} $QaWalk == 0
        StrCpy $1 0
        StrCpy $0 1117
      ${EndIf}
!endif
      ${If} $1 == 0
        ${If} $0 != 18
          StrCpy $Bad "чтение папки $R0 прервалось (ошибка Windows $0)"
        ${EndIf}
        ${Break}
      ${EndIf}
    ${Loop}
    System::Call 'kernel32::FindClose(p R2)'
  ${EndIf}
  System::Free $R4
  Pop $2
  Pop $1
  Pop $0
  Pop $R4
  Pop $R3
  Pop $R2
FunctionEnd
; Снимает ссылки внутри папки (путь на стеке), чтобы RMDir /r не зашёл по ним в чужие папки. Сам путь может быть ссылкой: тогда снимается он.
!macro DropLinksFn UN
Function ${UN}DropLinks
  Exch $R0
  Push $R2
  Push $R3
  Push $R4
  Push $0
  Push $1
  Push $2
  System::Alloc 592
  Pop $R4
  System::Call 'kernel32::FindFirstFileW(w "$R0", p R4) p .R2'
  ${If} $R2 != -1
    System::Call 'kernel32::FindClose(p R2)'
    System::Call '*$R4(i .r1, &v32, i .r2, i, &w260 .R3)'
    IntOp $0 $1 & 0x400
    ${If} $0 != 0
      IntOp $0 $2 & 0x20000000
    ${EndIf}
    IntOp $1 $1 & 0x10
    ${If} $0 != 0
      ${If} $1 != 0
        System::Call 'kernel32::RemoveDirectoryW(w R0)'
      ${Else}
        System::Call 'kernel32::DeleteFileW(w R0)'
      ${EndIf}
    ${ElseIf} $1 != 0
      System::Call 'kernel32::FindFirstFileW(w "$R0\*", p R4) p .R2'
      ${If} $R2 != -1
        ${Do}
          System::Call '*$R4(i .r1, &v32, i .r2, i, &w260 .R3)'
          IntOp $0 $1 & 0x410          ; папка или ссылка; обычные файлы пропускаются
          ${If} $0 != 0
          ${AndIf} $R3 != "."
          ${AndIf} $R3 != ".."
            Push "$R0\$R3"
            Call ${UN}DropLinks
          ${EndIf}
          System::Call 'kernel32::FindNextFileW(p R2, p R4) i .r1'
          ${If} $1 == 0
            ${Break}
          ${EndIf}
        ${Loop}
        System::Call 'kernel32::FindClose(p R2)'
      ${EndIf}
    ${EndIf}
  ${EndIf}
  System::Free $R4
  ClearErrors
  Pop $2
  Pop $1
  Pop $0
  Pop $R4
  Pop $R3
  Pop $R2
  Pop $R0
FunctionEnd
!macroend
!insertmacro DropLinksFn ""
!insertmacro DropLinksFn "un."
!macro SumsBegin FILE
  StrCpy $SumsCount 0
  StrCpy $SumsMode "sum"
  ClearErrors
  FileOpen $SumsFile "${FILE}" w
  ${If} ${Errors}
    StrCpy $Bad "не записан список сумм"
  ${EndIf}
  FileWriteUTF16LE /BOM $SumsFile "#sha256$\r$\n"
!macroend
!macro SumsAdd DIR NAME
  Push "${DIR}"
  Call PathKind
  Pop $R0
  ${If} $R0 == "dir"
    StrCpy $R0 "${DIR}"
    StrCpy $R1 "${NAME}"
    Call SumsDir
  ${ElseIf} $R0 != "none"
    StrCpy $Bad "не читается ${DIR}"
  ${EndIf}
!macroend
!macro SumsEnd
  ClearErrors
  FileWriteUTF16LE $SumsFile "#end $SumsCount$\r$\n"
  FileClose $SumsFile
  ${If} ${Errors}
    StrCpy $Bad "не записан список сумм"
  ${EndIf}
!macroend

; Сверка: $R0 — папка, $R1 — список, $R2 — какая его часть, $R3 — сколько первых знаков пути отбросить.
; Каждый файл списка обязан быть в папке с той же суммой. Нарушение — в $Bad. $CheckN — сколько файлов в этой части.
Function CheckSums
  Push $0
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  Push $6
  StrCpy $CheckN 0
  StrCpy $4 0
  StrCpy $6 ""
  StrLen $3 $R2
  ClearErrors
  FileOpen $0 "$R1" r
  ${If} ${Errors}
    StrCpy $Bad "нет списка сумм $R1"
  ${Else}
    ${Do}
      ClearErrors
      FileReadUTF16LE $0 $1
      ${If} ${Errors}
        ${Break}
      ${EndIf}
      ${Do}                     ; конец строки
        StrCpy $2 $1 1 -1
        ${If} $2 != "$\r"
        ${AndIf} $2 != "$\n"
          ${Break}
        ${EndIf}
        StrCpy $1 $1 -1
      ${Loop}
      StrCpy $2 $1 1
      ${If} $2 == "#"
        StrCpy $2 $1 5
        ${If} $2 == "#end "
          StrCpy $6 $1 "" 5
        ${EndIf}
      ${Else}
        IntOp $4 $4 + 1
        StrCpy $2 $1 "" 66
        StrCpy $5 $2 $3
        ${If} $5 == $R2
          StrCpy $5 $2 1 $3
          ${If} $5 == ""
          ${OrIf} $5 == "\"
            IntOp $CheckN $CheckN + 1
            StrCpy $2 $2 "" $R3
            Push "$R0\$2"
            Call FileSha
            Pop $5
            StrCpy $1 $1 64
            ${If} $5 == ""
              StrCpy $Bad "не читается $R0\$2"
            ${ElseIf} $5 != $1
              StrCpy $Bad "SHA-256 не совпал: $R0\$2"
            ${EndIf}
          ${EndIf}
        ${EndIf}
      ${EndIf}
    ${Loop}
    FileClose $0
    ${If} $6 == ""
    ${OrIf} $6 != $4
      StrCpy $Bad "список сумм неполный: $R1"
    ${EndIf}
  ${EndIf}
  Pop $6
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  Pop $0
FunctionEnd
; то же и ни одного лишнего файла. REAL — где лежит проверяемая часть
!macro Check DIR LIST PART SKIP REAL
  StrCpy $R0 "${DIR}"
  StrCpy $R1 "${LIST}"
  StrCpy $R2 "${PART}"
  StrCpy $R3 ${SKIP}
  Call CheckSums
  ; сколько файлов на самом деле; непрочитанная папка — отказ, а не «файлов нет»
  StrCpy $CountA 0
  Push "${REAL}"
  Call PathKind
  Pop $R0
  ${If} $R0 == "file"
    StrCpy $CountA 1
  ${ElseIf} $R0 == "dir"
    StrCpy $SumsMode "count"
    StrCpy $SumsCount 0
    StrCpy $R0 "${REAL}"
    Call SumsDir
    StrCpy $CountA $SumsCount
  ${ElseIf} $R0 == "denied"
    StrCpy $Bad "не читается ${REAL}"
  ${EndIf}
  ${If} $CountA != $CheckN
    StrCpy $Bad "файлов $CountA, в списке $CheckN: ${REAL}"
  ${EndIf}
!macroend
