import test from 'node:test'
import assert from 'node:assert/strict'
import zlib from 'node:zlib'
import { readDocument } from '../documents.js'

function assertJsonRoundTrip(value) {
  const raw = JSON.stringify(value)
  assert.equal(typeof raw, 'string')
  return JSON.parse(raw)
}

// ---------- Minimal ZIP builder for XLSX & security tests ----------

function buildZip(entries) {
  const localParts = []
  const cdParts = []
  let offset = 0
  for (const item of entries) {
    const nameBuf = Buffer.from(item.name, 'utf8')
    const raw = Buffer.isBuffer(item.data) ? item.data : Buffer.from(item.data, 'utf8')
    const method = item.method ?? 8
    const flags = item.flags ?? 0
    const comp = method === 0 ? raw : zlib.deflateRawSync(raw)
    const crc = item.crc32 ?? (zlib.crc32(raw) >>> 0)
    const uncompSize = item.declaredUncompSize ?? raw.length
    const compSize = item.declaredCompSize ?? comp.length

    const lfh = Buffer.alloc(30)
    lfh.writeUInt32LE(0x04034b50, 0)
    lfh.writeUInt16LE(20, 4)
    lfh.writeUInt16LE(flags, 6)
    lfh.writeUInt16LE(method, 8)
    lfh.writeUInt32LE(crc, 14)
    lfh.writeUInt32LE(compSize, 18)
    lfh.writeUInt32LE(uncompSize, 22)
    lfh.writeUInt16LE(nameBuf.length, 26)
    lfh.writeUInt16LE(0, 28)
    localParts.push(lfh, nameBuf, comp)

    const cdh = Buffer.alloc(46)
    cdh.writeUInt32LE(0x02014b50, 0)
    cdh.writeUInt16LE(20, 4)
    cdh.writeUInt16LE(20, 6)
    cdh.writeUInt16LE(flags, 8)
    cdh.writeUInt16LE(method, 10)
    cdh.writeUInt32LE(crc, 16)
    cdh.writeUInt32LE(compSize, 20)
    cdh.writeUInt32LE(uncompSize, 24)
    cdh.writeUInt16LE(nameBuf.length, 28)
    cdh.writeUInt16LE(0, 30)
    cdh.writeUInt16LE(0, 32)
    cdh.writeUInt32LE(offset, 42)
    cdParts.push(cdh, nameBuf)

    offset += lfh.length + nameBuf.length + comp.length
  }
  const cdBuf = Buffer.concat(cdParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(cdBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)
  return Buffer.concat([...localParts, cdBuf, eocd])
}

function buildSampleXlsx({ macros = false, externalLink = false, date1904 = false } = {}) {
  const wbXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
          xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  ${date1904 ? '<workbookPr date1904="1"/>' : '<workbookPr/>'}
  <sheets>
    <sheet name="销售明细" sheetId="1" r:id="rId1"/>
    <sheet name="汇总" sheetId="2" r:id="rId2"/>
    <sheet name="隐藏配置" sheetId="3" state="hidden" r:id="rId3"/>
  </sheets>
</workbook>`

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="worksheet" Target="worksheets/sheet3.xml"/>
</Relationships>`

  const ssXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="5" uniqueCount="5">
  <si><t>商品 &amp; 分类</t></si>
  <si><r><t>中文</t></r><r><t>富文本</t></r><rPh sb="0" eb="2"><t>ZHONGWEN</t></rPh></si>
  <si><t>第一行_x000A_第二行</t></si>
  <si><t>日期</t></si>
  <si><t>是否完成</t></si>
</sst>`

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1">
    <numFmt numFmtId="164" formatCode="yyyy&quot;年&quot;mm&quot;月&quot;dd&quot;日&quot;"/>
  </numFmts>
  <cellXfs count="3">
    <xf numFmtId="0"/>
    <xf numFmtId="14"/>
    <xf numFmtId="164"/>
  </cellXfs>
</styleSheet>`

  const sheet1Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" t="s"><v>0</v></c>
      <c r="B1" t="s"><v>3</v></c>
      <c r="C1" t="s"><v>4</v></c>
      <c r="D1" t="inlineStr"><is><t>金额(&lt;元&gt;)</t></is></c>
    </row>
    <row r="2">
      <c r="A2" t="s"><v>1</v></c>
      <c r="B2" s="1"><v>${date1904 ? 44196 : 45658}</v></c>
      <c r="C2" t="b"><v>1</v></c>
      <c r="D2"><v>123.5</v></c>
    </row>
    <row r="3">
      <c r="A3" t="s"><v>2</v></c>
      <c r="B3" s="2"><v>${date1904 ? 44197 : 45659}</v></c>
      <c r="C3" t="b"><v>0</v></c>
      <c r="D3"><f>SUM(D2:D2)</f><v>123.5</v></c>
    </row>
    <row r="4">
      <c r="A4" t="e"><v>#DIV/0!</v></c>
      <c r="B4"><f>1+2</f></c>
      <c r="C4" t="str"><f>CONCAT("a","b")</f><v>ab</v></c>
      <c r="D4"><v>999</v></c>
    </row>
  </sheetData>
</worksheet>`

  const sheet2Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1"><c r="A1" t="inlineStr"><is><t>总计</t></is></c><c r="B1"><v>42</v></c></row>
  </sheetData>
</worksheet>`

  const sheet3Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1"><c r="A1" t="inlineStr"><is><t>秘密参数</t></is></c></row>
  </sheetData>
</worksheet>`

  const entries = [
    { name: 'xl/workbook.xml', data: wbXml },
    { name: 'xl/_rels/workbook.xml.rels', data: relsXml },
    { name: 'xl/sharedStrings.xml', data: ssXml },
    { name: 'xl/styles.xml', data: stylesXml },
    { name: 'xl/worksheets/sheet1.xml', data: sheet1Xml },
    { name: 'xl/worksheets/sheet2.xml', data: sheet2Xml },
    { name: 'xl/worksheets/sheet3.xml', data: sheet3Xml },
  ]
  if (macros) entries.push({ name: 'xl/vbaProject.bin', data: Buffer.from('FAKE_VBA_NEVER_EXEC'), declaredUncompSize: 999999999 })
  if (externalLink) entries.push({ name: 'xl/externalLinks/externalLink1.xml', data: '<externalLink/>' })
  return buildZip(entries)
}

// ---------- Minimal PDF builder for pagination, CJK, OCR, encrypted tests ----------

function buildPdf(objects) {
  const parts = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'binary')]
  const offsets = [0]
  let pos = parts[0].length
  for (let i = 0; i < objects.length; i++) {
    const objId = i + 1
    const body = Buffer.isBuffer(objects[i]) ? objects[i] : Buffer.from(objects[i], 'latin1')
    const head = Buffer.from(`${objId} 0 obj\n`, 'latin1')
    const tail = Buffer.from('\nendobj\n', 'latin1')
    offsets.push(pos)
    parts.push(head, body, tail)
    pos += head.length + body.length + tail.length
  }
  const xrefPos = pos
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (let i = 1; i <= objects.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`
  parts.push(Buffer.from(xref, 'latin1'))
  return Buffer.concat(parts)
}

function pdfStream(strOrBuf, dictExtra = '') {
  const data = Buffer.isBuffer(strOrBuf) ? strOrBuf : Buffer.from(strOrBuf, 'latin1')
  return Buffer.concat([
    Buffer.from(`<< /Length ${data.length}${dictExtra ? ' ' + dictExtra : ''} >>\nstream\n`, 'latin1'),
    data,
    Buffer.from('\nendstream', 'latin1'),
  ])
}

function utf16Hex(text) {
  let out = ''
  for (let i = 0; i < text.length; i++) {
    out += text.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')
  }
  return out
}

function buildMultiPageChinesePdf() {
  // Uses a Type0 Identity-H font with a real ToUnicode CMap for Chinese text.
  const chars = [...'中文测试第一页第二页内容']
  const unique = [...new Set(chars)]
  const codeMap = new Map(unique.map((ch, idx) => [ch, idx + 1]))
  const encode = text => '<' + [...text].map(ch => codeMap.get(ch).toString(16).toUpperCase().padStart(4, '0')).join('') + '>'
  const bfEntries = unique.map(ch => `<${codeMap.get(ch).toString(16).toUpperCase().padStart(4, '0')}> <${utf16Hex(ch)}>`).join('\n')

  const toUnicode = `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
${unique.length} beginbfchar
${bfEntries}
endbfchar
endcmap
CMapName currentdict /CMap defineresource pop
end
end`

  const page1Stream = `BT /F1 12 Tf 72 720 Td (Hello Page 1) Tj 0 -20 Td /F2 12 Tf ${encode('中文测试第一页')} Tj ET`
  const page2Stream = `BT /F2 12 Tf 72 720 Td ${encode('第二页内容')} Tj ET`

  return buildPdf([
    // 1 Catalog
    '<< /Type /Catalog /Pages 2 0 R >>',
    // 2 Pages
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    // 3 Page 1
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 8 0 R >>',
    // 4 Page 2
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F2 6 0 R >> >> /Contents 9 0 R >>',
    // 5 Standard Helvetica
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    // 6 Type0 CJK font with ToUnicode
    '<< /Type /Font /Subtype /Type0 /BaseFont /FakeCJK /Encoding /Identity-H /DescendantFonts [7 0 R] /ToUnicode 10 0 R >>',
    // 7 CIDFont
    '<< /Type /Font /Subtype /CIDFontType2 /BaseFont /FakeCJK /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /DW 1000 /FontDescriptor << /Type /FontDescriptor /FontName /FakeCJK /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 800 /StemV 80 >> >>',
    // 8 Page 1 content
    pdfStream(page1Stream),
    // 9 Page 2 content
    pdfStream(page2Stream),
    // 10 ToUnicode stream
    pdfStream(toUnicode),
  ])
}

function buildUniGbCmapPdf() {
  // Uses Adobe predefined UniGB-UCS2-H CMap from local pdfjs-dist/cmaps/ (NO ToUnicode!).
  const hex = utf16Hex('群资料测试')
  const stream = `BT /F1 12 Tf 72 720 Td <${hex}> Tj ET`
  return buildPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [5 0 R] >>',
    '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 2 >> /DW 1000 /FontDescriptor << /Type /FontDescriptor /FontName /STSong-Light /Flags 4 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 800 /StemV 80 >> >>',
    pdfStream(stream),
  ])
}

function buildImageOnlyPdf() {
  const content = 'q 200 0 0 200 72 500 cm /Im1 Do Q'
  const pixel = Buffer.from([0xFF])
  return buildPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>',
    pdfStream(pixel, '/Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8'),
    pdfStream(content),
  ])
}

function buildBlankPdf() {
  return buildPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>',
    pdfStream(''),
  ])
}

function buildPuaPdf() {
  const toUnicode = `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
1 beginbfchar
<0001> <E001>
endbfchar
endcmap
CMapName currentdict /CMap defineresource pop
end
end`
  return buildPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type0 /BaseFont /FakePUA /Encoding /Identity-H /DescendantFonts [5 0 R] /ToUnicode 7 0 R >>',
    '<< /Type /Font /Subtype /CIDFontType2 /BaseFont /FakePUA /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /DW 1000 /FontDescriptor << /Type /FontDescriptor /FontName /FakePUA /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 800 /StemV 80 >> >>',
    pdfStream('BT /F1 12 Tf 72 720 Td <0001> Tj ET'),
    pdfStream(toUnicode),
  ])
}

function buildEncryptedPdf() {
  const oHex = '00'.repeat(32)
  const uHex = '11'.repeat(32)
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
    `<< /Filter /Standard /V 1 /R 2 /O <${oHex}> /U <${uHex}> /P -4 >>`,
  ]
  const parts = [Buffer.from('%PDF-1.4\n', 'latin1')]
  const offsets = [0]
  let pos = parts[0].length
  for (let i = 0; i < objects.length; i++) {
    const head = Buffer.from(`${i + 1} 0 obj\n`, 'latin1')
    const body = Buffer.from(objects[i], 'latin1')
    const tail = Buffer.from('\nendobj\n', 'latin1')
    offsets.push(pos)
    parts.push(head, body, tail)
    pos += head.length + body.length + tail.length
  }
  const xrefPos = pos
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (let i = 1; i <= objects.length; i++) xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Encrypt 4 0 R /ID [<${'AA'.repeat(16)}> <${'AA'.repeat(16)}>] >>\nstartxref\n${xrefPos}\n%%EOF\n`
  parts.push(Buffer.from(xref, 'latin1'))
  return Buffer.concat(parts)
}

// ---------- Tests ----------

test('rejects file paths, empty input, bad args and unsupported formats', async () => {
  await assert.rejects(() => readDocument('C:/secret/report.pdf', 'report.pdf'), /不接受文件路径/)
  await assert.rejects(() => readDocument(new Uint8Array(0), 'a.csv'), /为空/)
  await assert.rejects(() => readDocument(Buffer.from('abc'), 'a.csv', 'bad'), /对象/)
  await assert.rejects(() => readDocument(Buffer.from('abc'), 'a.exe'), /不支持/)
  await assert.rejects(() => readDocument(Buffer.from([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]), 'old.xls'), /OLE2/)
  await assert.rejects(() => readDocument(Buffer.from('not a pdf'), 'fake.pdf'), /%PDF-/)
  await assert.rejects(() => readDocument(Buffer.from('not a zip'), 'fake.xlsx'), /ZIP/)
})

test('PDF pagination, Chinese ToUnicode extraction, offset/limit, and JSON serializability', async () => {
  const bytes = buildMultiPageChinesePdf()
  const p1 = assertJsonRoundTrip(await readDocument(bytes, '群资料.pdf', { page: 1 }))
  assert.equal(p1.kind, 'pdf')
  assert.equal(p1.page, 1)
  assert.equal(p1.totalPages, 2)
  assert.equal(p1.hasNextPage, true)
  assert.equal(p1.encrypted, false)
  assert.match(p1.text, /Hello Page 1/)
  assert.match(p1.text, /中文测试第一页/)

  const p1Slice = assertJsonRoundTrip(await readDocument(bytes, '群资料.pdf', { page: 1, offset: 0, limit: 5 }))
  assert.equal(p1Slice.charCount, 5)
  assert.equal(p1Slice.truncated, true)
  assert.equal(p1Slice.nextOffset, 5)

  const p2 = assertJsonRoundTrip(await readDocument(bytes, '群资料.pdf', { page: 2 }))
  assert.equal(p2.page, 2)
  assert.equal(p2.hasNextPage, false)
  assert.match(p2.text, /第二页内容/)

  await assert.rejects(() => readDocument(bytes, '群资料.pdf', { page: 3 }), /超出范围/)
  await assert.rejects(() => readDocument(bytes, '群资料.pdf', { page: 0 }), /整数/)
})

test('PDF predefined CJK CMap (UniGB-UCS2-H) loads locally without any remote fetch', async () => {
  const originalFetch = globalThis.fetch
  let fetchCalled = false
  globalThis.fetch = async () => {
    fetchCalled = true
    throw new Error('remote fetch is forbidden')
  }
  try {
    const res = assertJsonRoundTrip(await readDocument(buildUniGbCmapPdf(), 'gb-cmap.pdf', { page: 1 }))
    assert.equal(fetchCalled, false)
    assert.equal(res.kind, 'pdf')
    assert.match(res.text, /群资料测试/)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('PDF honestly reports OCR needed for image-only, blank, garbled and encrypted PDFs', async () => {
  const img = assertJsonRoundTrip(await readDocument(buildImageOnlyPdf(), 'scan.pdf'))
  assert.equal(img.hasImages, true)
  assert.equal(img.needsOcr, true)
  assert.equal(img.text, '')
  assert.ok(img.warnings.some(w => /OCR/.test(w)))

  const blank = assertJsonRoundTrip(await readDocument(buildBlankPdf(), 'blank.pdf'))
  assert.equal(blank.hasImages, false)
  assert.equal(blank.needsOcr, false)
  assert.equal(blank.text, '')
  assert.ok(blank.warnings.length > 0)

  const pua = assertJsonRoundTrip(await readDocument(buildPuaPdf(), 'pua.pdf'))
  assert.equal(pua.needsOcr, true)
  assert.ok(pua.warnings.some(w => /OCR/.test(w)))

  const enc = assertJsonRoundTrip(await readDocument(buildEncryptedPdf(), 'locked.pdf'))
  assert.equal(enc.encrypted, true)
  assert.equal(enc.needsPassword, true)
  assert.equal(enc.page, null)
  assert.ok(enc.warnings.some(w => /加密|密码/.test(w)))
})

test('XLSX sheet list, selection by name/index, Chinese, dates, formulas and macro warnings', async () => {
  const xlsx = buildSampleXlsx({ macros: true, externalLink: true })

  const list = assertJsonRoundTrip(await readDocument(xlsx, '报表.xlsm', { listOnly: true }))
  assert.equal(list.kind, 'xlsx')
  assert.equal(list.listOnly, true)
  assert.equal(list.hasMacros, true)
  assert.deepEqual(list.sheets, [
    { index: 1, name: '销售明细', state: 'visible' },
    { index: 2, name: '汇总', state: 'visible' },
    { index: 3, name: '隐藏配置', state: 'hidden' },
  ])
  assert.equal(list.sheet, null)
  assert.ok(list.warnings.some(w => /宏/.test(w)))
  assert.ok(list.warnings.some(w => /外部链接/.test(w)))

  const s1 = assertJsonRoundTrip(await readDocument(xlsx, '报表.xlsx', { sheet: '销售明细' }))
  assert.equal(s1.sheet.name, '销售明细')
  assert.equal(s1.totalRows, 4)
  assert.equal(s1.totalCols, 4)
  assert.deepEqual(s1.rows[0], ['商品 & 分类', '日期', '是否完成', '金额(<元>)'])
  assert.deepEqual(s1.rows[1], ['中文富文本', '2025-01-01', true, 123.5])
  assert.deepEqual(s1.rows[2], ['第一行\n第二行', '2025-01-02', false, 123.5])
  assert.deepEqual(s1.rows[3], ['#DIV/0!', null, 'ab', 999])
  assert.equal(s1.missingFormulaValues, 1)
  assert.ok(s1.warnings.some(w => /不执行公式/.test(w)))
  assert.ok(s1.warnings.some(w => /缺少缓存结果/.test(w)))

  const s2 = assertJsonRoundTrip(await readDocument(xlsx, '报表.xlsx', { sheet: 2 }))
  assert.equal(s2.sheet.name, '汇总')
  assert.deepEqual(s2.rows, [['总计', 42]])

  const s3 = assertJsonRoundTrip(await readDocument(xlsx, '报表.xlsx', { sheet: '隐藏配置' }))
  assert.equal(s3.sheet.state, 'hidden')
  assert.ok(s3.warnings.some(w => /隐藏表/.test(w)))
  assert.deepEqual(s3.rows, [['秘密参数']])

  const sub = assertJsonRoundTrip(await readDocument(xlsx, '报表.xlsx', { sheet: '1', range: '$B$2:$D$3', offset: 1, limit: 1 }))
  assert.equal(sub.range, 'B3:D3')
  assert.equal(sub.startRow, 3)
  assert.equal(sub.startCol, 2)
  assert.deepEqual(sub.rows, [['2025-01-02', false, 123.5]])

  const clipped = assertJsonRoundTrip(await readDocument(xlsx, '报表.xlsx', { sheet: 1, maxChars: 60 }))
  assert.equal(clipped.truncated, true)
  assert.ok(clipped.nextOffset !== null)
  assert.ok(clipped.rowCount >= 1 && clipped.rowCount < 4)

  const xlsx1904 = buildSampleXlsx({ date1904: true })
  const d1904 = assertJsonRoundTrip(await readDocument(xlsx1904, 'mac.xlsx', { sheet: 1, range: 'B2:B2' }))
  assert.deepEqual(d1904.rows, [['2025-01-01']])

  await assert.rejects(() => readDocument(xlsx, '报表.xlsx', { sheet: '不存在' }), /未找到工作表/)
  await assert.rejects(() => readDocument(xlsx, '报表.xlsx', { sheet: 99 }), /超出范围/)
})

test('XLSX rejects zip bombs, path traversal, encrypted entries and XXE', async () => {
  // 1) Forged tiny declared size that inflates over 32 MiB.
  const hugeZeros = Buffer.alloc(33 * 1024 * 1024, 0x41)
  const forgedBomb = buildZip([
    { name: 'xl/workbook.xml', data: hugeZeros, declaredUncompSize: 100 },
  ])
  await assert.rejects(() => readDocument(forgedBomb, 'bomb.xlsx'), /压缩炸弹|上限/)

  // 2) Declared huge uncompressed size.
  const declaredBomb = buildZip([
    { name: 'xl/workbook.xml', data: '<workbook/>', declaredUncompSize: 100 * 1024 * 1024 },
  ])
  await assert.rejects(() => readDocument(declaredBomb, 'declared-bomb.xlsx'), /压缩炸弹|上限/)

  // 3) Path traversal entry.
  const traversal = buildZip([
    { name: '../evil.xml', data: '<x/>' },
  ])
  await assert.rejects(() => readDocument(traversal, 'trav.xlsx'), /路径穿越/)

  // 4) Encrypted entry.
  const encryptedZip = buildZip([
    { name: 'xl/workbook.xml', data: '<workbook/>', flags: 1 },
  ])
  await assert.rejects(() => readDocument(encryptedZip, 'enc.xlsx'), /已加密/)

  // 5) XXE / DOCTYPE declaration.
  const xxe = buildZip([
    { name: 'xl/workbook.xml', data: '<!DOCTYPE x [<!ENTITY a "boom">]><workbook/>' },
  ])
  await assert.rejects(() => readDocument(xxe, 'xxe.xlsx'), /DTD|实体/)
})

test('CSV and TSV support UTF-8, BOM, UTF-16LE, GB18030, quotes, ranges and pagination', async () => {
  const csvText = '\uFEFF姓名,备注,分数\r\n"张三","含,逗号和""引号""\n第二行",95\r\n李四,普通,88\r\n王五,末尾,'
  const r1 = assertJsonRoundTrip(await readDocument(Buffer.from(csvText, 'utf8'), '成绩.csv'))
  assert.equal(r1.kind, 'csv')
  assert.equal(r1.encoding, 'utf-8-bom')
  assert.equal(r1.totalRows, 4)
  assert.equal(r1.totalCols, 3)
  assert.deepEqual(r1.rows[0], ['姓名', '备注', '分数'])
  assert.deepEqual(r1.rows[1], ['张三', '含,逗号和"引号"\n第二行', '95'])
  assert.deepEqual(r1.rows[3], ['王五', '末尾', ''])

  const page = assertJsonRoundTrip(await readDocument(Buffer.from(csvText, 'utf8'), '成绩.csv', { range: 'A2:B4', offset: 1, limit: 1 }))
  assert.equal(page.range, 'A3:B3')
  assert.deepEqual(page.rows, [['李四', '普通']])
  assert.equal(page.nextOffset, 2)
  assert.equal(page.truncated, true)

  // GB18030 raw bytes for "名称,数量\r\n苹果,3"
  const gbBytes = Buffer.from([
    0xC3, 0xFB, 0xB3, 0xC6, 0x2C, 0xCA, 0xFD, 0xC1, 0xBF, 0x0D, 0x0A,
    0xC6, 0xBB, 0xB9, 0xFB, 0x2C, 0x33,
  ])
  const gb = assertJsonRoundTrip(await readDocument(gbBytes, 'gb.csv'))
  assert.equal(gb.encoding, 'gb18030')
  assert.deepEqual(gb.rows, [['名称', '数量'], ['苹果', '3']])

  // UTF-16LE BOM
  const u16 = Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from('甲\t乙\n1\t2', 'utf16le')])
  const tsv = assertJsonRoundTrip(await readDocument(u16, 'data.tsv'))
  assert.equal(tsv.encoding, 'utf-16le')
  assert.equal(tsv.delimiter, '\t')
  assert.deepEqual(tsv.rows, [['甲', '乙'], ['1', '2']])

  // Unclosed quote warning
  const broken = assertJsonRoundTrip(await readDocument(Buffer.from('a,b\n"hello,world', 'utf8'), 'broken.csv'))
  assert.ok(broken.warnings.some(w => /未闭合/.test(w)))

  // Reject binary NUL bytes
  await assert.rejects(() => readDocument(Buffer.from([0x61, 0x00, 0x62]), 'bin.csv'), /空字节/)
})
