/**
 * admin_destajo.js  (archivo NUEVO en GitHub, junto a admin.html)
 * Pestañas "Destajo" e "Historial" de Administración (usan el PIN de Gerencia capturado al entrar al módulo):
 * consulta de destajo por rango de fechas, exportación a Excel (.xlsx con formato precargado) y PDF,
 * y consulta del historial de cambios por IP.
 * Usa req(), esc(), show() y money de admin.html; jsPDF 2.5.1 se carga en admin.html.
 */
(function () {
  'use strict';

  var PAL = ['#1f4e79', '#08776b', '#4b5d73', '#7a6a4f', '#355c7d', '#5b6b73'];
  var C = { band: '#0d3b36', teal: '#08776b', text: '#18312d', muted: '#72817e', line: '#dfe7e4', card: '#f7faf9', track: '#e7eeec' };
  var nf = new Intl.NumberFormat('es-MX');
  var money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

    function num(v) { return Number(v) || 0; }
  function dmy(v) {
    var m = String(v == null ? '' : v).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[3] + '/' + m[2] + '/' + m[1] : String(v == null ? '' : v);
  }
  function rgb(hex) {
    var n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function loadLogo() {
    return fetch('Logo_JV%20International.png')
      .then(function (r) { if (!r.ok) throw new Error('logo'); return r.blob(); })
      .then(function (b) {
        return new Promise(function (resolve, reject) {
          var fr = new FileReader();
          fr.onload = function () {
            var img = new Image();
            img.onload = function () {
              /* El logotipo original es de 4500 px: se reduce y se aplana sobre blanco (JPEG) para que el PDF pese poco. */
              try {
                var k = Math.min(1, 640 / img.naturalWidth), cw = Math.max(1, Math.round(img.naturalWidth * k)), ch = Math.max(1, Math.round(img.naturalHeight * k));
                var cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
                var cx = cv.getContext('2d'); cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, cw, ch); cx.drawImage(img, 0, 0, cw, ch);
                resolve({ data: cv.toDataURL('image/jpeg', 0.92), fmt: 'JPEG', w: img.naturalWidth, h: img.naturalHeight });
              } catch (e) { resolve({ data: fr.result, fmt: 'PNG', w: img.naturalWidth, h: img.naturalHeight }); }
            };
            img.onerror = reject;
            img.src = fr.result;
          };
          fr.onerror = reject;
          fr.readAsDataURL(b);
        });
      })
      .catch(function () { return null; });
  }

  /* ---------- Dibujo ---------- */

  function Pdf(jsPDF, logo) {
    this.doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4', compress: true });
    this.W = this.doc.internal.pageSize.getWidth();
    this.H = this.doc.internal.pageSize.getHeight();
    this.M = 36;
    this.logo = logo;
  }

  Pdf.prototype.fill = function (hex) { var c = rgb(hex); this.doc.setFillColor(c[0], c[1], c[2]); };
  Pdf.prototype.stroke = function (hex) { var c = rgb(hex); this.doc.setDrawColor(c[0], c[1], c[2]); };
  Pdf.prototype.color = function (hex) { var c = rgb(hex); this.doc.setTextColor(c[0], c[1], c[2]); };
  Pdf.prototype.font = function (size, bold) { this.doc.setFont('helvetica', bold ? 'bold' : 'normal'); this.doc.setFontSize(size); };

  Pdf.prototype.fit = function (text, maxW) {
    var d = this.doc, t = String(text == null ? '' : text);
    if (d.getTextWidth(t) <= maxW) return t;
    while (t.length > 1 && d.getTextWidth(t + '…') > maxW) t = t.slice(0, -1);
    return t + '…';
  };

  Pdf.prototype.header = function (title, rangeText) {
    var d = this.doc, W = this.W;
    this.fill(C.band); d.rect(0, 0, W, 64, 'F');
    // logotipo sobre caja blanca
    this.fill('#ffffff'); d.roundedRect(this.M, 12, 112, 40, 5, 5, 'F');
    if (this.logo) {
      var maxW = 100, maxH = 30, r = Math.min(maxW / this.logo.w, maxH / this.logo.h);
      var w = this.logo.w * r, h = this.logo.h * r;
      d.addImage(this.logo.data, this.logo.fmt || 'PNG', this.M + (112 - w) / 2, 12 + (40 - h) / 2, w, h);
    } else {
      this.color(C.band); this.font(9, true); d.text('JV INTERNATIONAL', this.M + 56, 36, { align: 'center' });
    }
    this.color('#ffffff'); this.font(17, true); d.text(title, W / 2, 38, { align: 'center' });
    this.font(8.5, false); d.text(rangeText, W - this.M, 28, { align: 'right' });
  };

  Pdf.prototype.footers = function (generated) {
    var d = this.doc, n = d.getNumberOfPages();
    for (var i = 1; i <= n; i++) {
      d.setPage(i);
      this.stroke(C.line); d.setLineWidth(0.6); d.line(this.M, this.H - 30, this.W - this.M, this.H - 30);
      this.color(C.muted); this.font(7.5, false);
      d.text('JV International Solutions Inc. · Generado: ' + generated, this.M, this.H - 18);
      d.text('Página ' + i + ' de ' + n, this.W - this.M, this.H - 18, { align: 'right' });
      this.color('#ffffff'); this.font(8.5, false);
      d.text('Página ' + i + ' de ' + n, this.W - this.M, 44, { align: 'right' });
    }
  };

  Pdf.prototype.card = function (x, y, w, h, label, value, note, valueSize) {
    var d = this.doc;
    this.fill(C.card); this.stroke(C.line); d.setLineWidth(0.8); d.roundedRect(x, y, w, h, 5, 5, 'FD');
    this.color(C.muted); this.font(7.5, false); d.text(String(label).toUpperCase(), x + 12, y + 16);
    this.color(C.text); this.font(valueSize || 18, true); d.text(this.fit(value, w - 24), x + 12, y + 38);
    if (note) { this.color(C.muted); this.font(7.5, false); d.text(this.fit(note, w - 24), x + 12, y + h - 9); }
  };

  /** Barras horizontales con valor y % del total. rows: [{label, value}] */
  Pdf.prototype.hbars = function (x, y, w, title, rows, unit, color) {
    var d = this.doc, rowH = 21, labelW = 118, valueW = 92;
    this.color(C.text); this.font(11, true); d.text(title, x, y);
    y += 14;
    if (!rows.length) { this.color(C.muted); this.font(9, false); d.text('Sin datos', x, y + 14); return y + 30; }
    var max = Math.max.apply(null, rows.map(function (r) { return r.value; })) || 1;
    var total = rows.reduce(function (s, r) { return s + r.value; }, 0) || 1;
    var trackX = x + labelW, trackW = w - labelW - valueW;
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i], cy = y + i * rowH + 8;
      this.color(C.text); this.font(8, false); d.text(this.fit(r.label, labelW - 8), x, cy + 3);
      this.fill(C.track); d.roundedRect(trackX, cy - 3, trackW, 7, 3.5, 3.5, 'F');
      var bw = Math.max(3, trackW * r.value / max);
      this.fill(color || PAL[0]); d.roundedRect(trackX, cy - 3, bw, 7, 3.5, 3.5, 'F');
      this.color(C.text); this.font(8, true); d.text(typeof unit === 'function' ? unit(r.value) : nf.format(r.value) + (unit || ''), x + w, cy + 3, { align: 'right' });
      this.color(C.muted); this.font(7, false); d.text((r.value * 100 / total).toFixed(1) + '%', x + w - 52, cy + 3, { align: 'right' });
    }
    return y + rows.length * rowH;
  };

  Pdf.prototype.table = function (x, y, w, title, head, cols, rows) {
    var d = this.doc, rowH = 17;
    this.color(C.text); this.font(11, true); d.text(title, x, y);
    y += 8;
    this.fill('#eaf1ef'); d.rect(x, y, w, rowH, 'F');
    this.color('#3f5550'); this.font(7.5, true);
    head.forEach(function (h, i) { d.text(h.toUpperCase(), cols[i].x + (cols[i].right ? cols[i].w : 0) + 6 * (cols[i].right ? -1 : 1), y + 11.5, { align: cols[i].right ? 'right' : 'left' }); });
    y += rowH;
    var self = this;
    if (!rows.length) { this.color(C.muted); this.font(9, false); d.text('Sin datos', x + 6, y + 13); return y + rowH; }
    rows.forEach(function (r, ri) {
      if (ri % 2) { self.fill('#f7faf9'); d.rect(x, y, w, rowH, 'F'); }
      self.color(C.text); self.font(8, false);
      r.forEach(function (cell, i) {
        var c = cols[i];
        d.text(self.fit(cell, c.w - 12), c.x + (c.right ? c.w - 6 : 6), y + 11.5, { align: c.right ? 'right' : 'left' });
      });
      y += rowH;
    });
    self.stroke(C.line); d.setLineWidth(0.6); d.line(x, y, x + w, y);
    return y;
  };


  /* ---------- Excel (.xlsx propio, sin librerías) ---------- */

  var CRC = (function () {
    var t = [], n, c, k;
    for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

  /** ZIP sin compresión. files: [{name, data(string)}] -> Uint8Array */
  function zip(files) {
    var enc = new TextEncoder(), parts = [], central = [], offset = 0;
    function u16(v) { return [v & 255, (v >> 8) & 255]; }
    function u32(v) { return [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255]; }
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = enc.encode(f.data), crc = crc32(data);
      var local = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0));
      parts.push(new Uint8Array(local), name, data);
      central.push({ name: name, crc: crc, size: data.length, offset: offset });
      offset += local.length + name.length + data.length;
    });
    var cdStart = offset, cdSize = 0;
    central.forEach(function (c) {
      var h = [].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(c.crc), u32(c.size), u32(c.size), u16(c.name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(c.offset));
      parts.push(new Uint8Array(h), c.name);
      cdSize += h.length + c.name.length;
    });
    parts.push(new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(central.length), u16(central.length), u32(cdSize), u32(cdStart), u16(0))));
    var total = parts.reduce(function (s, p) { return s + p.length; }, 0), out = new Uint8Array(total), pos = 0;
    parts.forEach(function (p) { out.set(p, pos); pos += p.length; });
    return out;
  }

  function xesc(v) { return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''); }
  function unit(x) { return x.costoUnitario != null ? num(x.costoUnitario) : (num(x.operaciones) ? num(x.costo) / num(x.operaciones) : 0); }
  function colL(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  var DOW = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  function isoDate(y, m, d) { return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'); }
  /** Lista de fechas ISO entre desde y hasta (incluidas). */
  function dayList(desde, hasta) {
    var a = desde.split('-').map(Number), b = hasta.split('-').map(Number), out = [];
    var t = Date.UTC(a[0], a[1] - 1, a[2]), e = Date.UTC(b[0], b[1] - 1, b[2]);
    for (; t <= e && out.length < 400; t += 86400000) { var x = new Date(t); out.push(isoDate(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate())); }
    return out;
  }
  function dowOf(iso) { var a = iso.split('-').map(Number); return DOW[new Date(Date.UTC(a[0], a[1] - 1, a[2])).getUTCDay()]; }
  function shortDate(iso) { return iso.slice(8, 10) + '/' + iso.slice(5, 7); }
  function serial(iso) { var a = iso.split('-').map(Number); return Date.UTC(a[0], a[1] - 1, a[2]) / 86400000 + 25569; }
  /** ¿Hay pago por día configurado (algún monto > 0) y calculado para este rango? */
  function payOn(d) { return !!(d && d.pago && d.pago.habilitado && d.pago.configurado && d.total && d.total.pagar !== undefined); }
  var ESTADO = { DIA: 'Día sin producción · pago autorizado', PEND: 'Pendiente de autorización', AUS: 'Ausencia · no se paga', COMP: 'Complemento autorizado' };
  function adicional(x) { return x.estado === 'DIA' ? num(x.pagoDia) : (x.estado === 'COMP' ? Math.round((num(x.pagoDia) - num(x.prod)) * 100) / 100 : 0); }
  /** Semana ISO de una fecha yyyy-mm-dd. */
  function isoWeek(iso) {
    var a = iso.split('-').map(Number), dt = new Date(Date.UTC(a[0], a[1] - 1, a[2])), dn = dt.getUTCDay() || 7;
    dt.setUTCDate(dt.getUTCDate() + 4 - dn);
    return Math.ceil(((dt - Date.UTC(dt.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
  }
  function weekLabel(d) { var a = isoWeek(d.desde), b = isoWeek(d.hasta); return a === b ? 'Semana ' + a : 'Semanas ' + a + ' - ' + b; }
  var MOT_ABR = { 'Vacaciones': 'Vac.', 'Incapacidad': 'Inc.', 'Suspensión': 'Sus.', 'Permiso': 'Perm.', 'Falta': 'Falta', 'Otro': 'Otro' };
  /** Qué se muestra en la celda de un operador en un día (Excel y PDF): v texto/número, n monto que se paga, k tipo (dest, dia, pend, aus, fest, vac). */
  function dayInfo(o, z, pay, hol) {
    var base = (o.fechas || {})[z], e = pay && o.dias ? o.dias[z] : null;
    if (!pay) return { v: base == null ? null : base, n: num(base), k: 'plain' };
    if (e) {
      if (e.estado === 'DIA' || e.estado === 'COMP') return { v: num(e.pago), n: num(e.pago), k: 'dia' };
      if (e.estado === 'PEND') return { v: num(e.prod), n: num(e.prod), k: 'pend' };
      var m = e.motivo || 'Ausencia';
      return { v: m, n: num(e.prod), k: 'aus', prod: num(e.prod), txt: true };
    }
    if (hol && hol[z]) return num(base) ? { v: num(base), n: num(base), k: 'festp' } : { v: 'Festivo', n: 0, k: 'fest', txt: true };
    if (base == null) return { v: null, n: 0, k: 'vacio' };
    return { v: num(base), n: num(base), k: 'dest' };
  }
  var MAXCOLS = 31;   /* días con columna propia en vista previa y Excel */
  var MAXPDF = 14;    /* días con columna propia en el PDF */

  /* estilos: 0 normal, 1 título, 2 subtítulo, 3 encabezado, 4 texto, 5 entero, 6 moneda, 7 %, 8 total texto, 9 total entero, 10 total moneda, 11 total %, 12 etiqueta, 13 valor KPI moneda, 14 valor KPI entero, 15 fecha, 16 $ destajo (verde), 17 $ pago por día (azul), 18 $ pendiente (ámbar), 19 $ festivo con producción, 20 texto ausencia (rojo), 21 texto Festivo (morado), 22 encabezado Total destajo, 23 $ total destajo (dorado), 24-28 leyenda verde/azul/ámbar/rojo/morado, 29 etiqueta Semana, 30 $ total destajo en negrita */
  var STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="3"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00"/><numFmt numFmtId="165" formatCode="0.0%"/><numFmt numFmtId="166" formatCode="dd/mm/yyyy"/></numFmts>' +
    '<fonts count="9">' +
    '<font><sz val="10"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="16"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
    '<font><i/><sz val="9"/><color rgb="FF72817E"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="10"/><color rgb="FF18312D"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="8"/><color rgb="FF72817E"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="14"/><color rgb="FF0B2926"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="10"/><color rgb="FF9B2C20"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="10"/><color rgb="FF5B3A8C"/><name val="Calibri"/></font>' +
    '</fonts>' +
    '<fills count="12"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FF0D3B36"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FF08776B"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFEAF1EF"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFE3F4E8"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFDCEBFA"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFFFF1CC"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFF9D9D5"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFE8DDF5"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFB26A00"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFFFF4DC"/></patternFill></fill></fills>' +
    '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border><left style="thin"><color rgb="FFDFE7E4"/></left><right style="thin"><color rgb="FFDFE7E4"/></right><top style="thin"><color rgb="FFDFE7E4"/></top><bottom style="thin"><color rgb="FFDFE7E4"/></bottom><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="31">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"><alignment vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>' +
    '<xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' +
    '<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' +
    '<xf numFmtId="0" fontId="4" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="3" fontId="4" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="164" fontId="4" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="165" fontId="4" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="164" fontId="6" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyAlignment="1"><alignment horizontal="left"/></xf>' +
    '<xf numFmtId="3" fontId="6" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyAlignment="1"><alignment horizontal="left"/></xf>' +
    '<xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>' +
    '<xf numFmtId="164" fontId="0" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="164" fontId="0" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="164" fontId="0" fillId="7" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="164" fontId="0" fillId="9" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="0" fontId="7" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="8" fillId="9" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="3" fillId="10" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="164" fontId="0" fillId="11" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="0" fontId="4" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="4" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="4" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="7" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="8" fillId="9" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="6" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left"/></xf>' +
    '<xf numFmtId="164" fontId="4" fillId="11" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  /** Hoja: cells = [{r, c, v, s, f}] ; opts {widths, merges, freeze, filter, heights} */
  function sheetXml(cells, o) {
    var byRow = {};
    cells.forEach(function (c) { (byRow[c.r] = byRow[c.r] || []).push(c); });
    var rows = Object.keys(byRow).map(Number).sort(function (a, b) { return a - b; }).map(function (r) {
      var h = o.heights && o.heights[r] ? ' ht="' + o.heights[r] + '" customHeight="1"' : '';
      return '<row r="' + r + '"' + h + '>' + byRow[r].sort(function (a, b) { return a.c - b.c; }).map(function (c) {
        var ref = colL(c.c) + r, s = ' s="' + (c.s || 0) + '"';
        if (c.v == null && !c.f) return '<c r="' + ref + '"' + s + '/>';
        if (typeof c.v === 'number' || (c.f && typeof c.v !== 'string')) return '<c r="' + ref + '"' + s + '>' + (c.f ? '<f>' + xesc(c.f) + '</f>' : '') + '<v>' + (Number(c.v) || 0) + '</v></c>';
        return '<c r="' + ref + '"' + s + ' t="inlineStr"><is><t xml:space="preserve">' + xesc(c.v) + '</t></is></c>';
      }).join('') + '</row>';
    }).join('');
    var xs = o.freezeCols || 0;
    var pane = o.freeze ? '<sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ' + (xs ? 'xSplit="' + xs + '" ' : '') + 'ySplit="' + o.freeze + '" topLeftCell="' + colL(xs) + (o.freeze + 1) + '" activePane="' + (xs ? 'bottomRight' : 'bottomLeft') + '" state="frozen"/></sheetView></sheetViews>' : '<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' + pane + '<sheetFormatPr defaultRowHeight="15"/>' +
      '<cols>' + o.widths.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols>' +
      '<sheetData>' + rows + '</sheetData>' +
      (o.filter ? '<autoFilter ref="' + o.filter + '"/>' : '') +
      (o.merges && o.merges.length ? '<mergeCells count="' + o.merges.length + '">' + o.merges.map(function (m) { return '<mergeCell ref="' + m + '"/>'; }).join('') + '</mergeCells>' : '') +
      '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
  }

  function buildXlsx(d) {
    var ops = d.operadores || [], n = ops.length, det = d.detalleDia || [], now = new Date();
    var days = dayList(d.desde, d.hasta), withDays = days.length <= MAXCOLS, nd = withDays ? days.length : 0;
    var rango = 'Rango de fechas: ' + dmy(d.desde) + ' - ' + dmy(d.hasta);
    var gen = 'Generado: ' + now.toLocaleDateString('es-MX') + ' ' + now.toLocaleTimeString('es-MX') + ' · Solo Gerencia General';

    /* ---- Hoja 1: Destajo por operador (misma información que la vista previa) ---- */
    var cells = [], H = 5, first = H + 1, last = H + n, tot = last + 1;
    var pay = payOn(d), cOps = 1, cD0 = 2, cTot = 2 + nd, cPct = 3 + nd, cP1 = 4 + nd, cP2 = 5 + nd, cP3 = 6 + nd, nCols = (pay ? 7 : 4) + nd;
    function put(r, c, v, s, f) { cells.push({ r: r, c: c, v: v, s: s, f: f }); }
    for (var i = 0; i < nCols; i++) put(1, i, i ? null : 'JV INTERNATIONAL SOLUTIONS INC. · INFORME DE DESTAJO', 1);
    put(2, 0, rango, 2); put(3, 0, gen, 2); put(4, 0, weekLabel(d), 29);
    var hol = pay ? (d.pago.feriados || {}) : {};
    put(H, 0, 'Operador', 3); put(H, cOps, 'Operaciones', 3);
    days.slice(0, nd).forEach(function (x, k) { put(H, cD0 + k, dowOf(x) + '\n' + shortDate(x), 3); });
    put(H, cTot, pay ? 'TOTAL DESTAJO\n(producido)' : 'TOTAL DESTAJO', 22); put(H, cPct, '% del costo', 3);
    if (pay) { put(H, cP1, 'Pago por días sin producción (autorizados)', 3); put(H, cP2, 'Complemento autorizado', 3); put(H, cP3, 'Total a pagar', 3); }
    var grand = d.total.costo || 0;
    ops.forEach(function (o, k) {
      var r = first + k;
      put(r, 0, o.personal, 4); put(r, cOps, o.operaciones, 5);
      days.slice(0, nd).forEach(function (x, j) {
        var inf = dayInfo(o, x, pay, hol), st = { plain: 6, dest: 16, dia: 17, pend: 18, aus: 20, fest: 21, festp: 19, vacio: 4 }[inf.k];
        put(r, cD0 + j, inf.v, st);
      });
      /* Con pago por día las celdas muestran lo que se paga; el total de destajo es lo producido. */
      if (nd && !pay) put(r, cTot, o.costo, 30, 'SUM(' + colL(cD0) + r + ':' + colL(cD0 + nd - 1) + r + ')'); else put(r, cTot, o.costo, 30);
      put(r, cPct, grand ? o.costo / grand : 0, 7, 'IF($' + colL(cTot) + '$' + tot + '=0,0,' + colL(cTot) + r + '/$' + colL(cTot) + '$' + tot + ')');
      if (pay) { put(r, cP1, num(o.pagoDiasSinProd), 6); put(r, cP2, num(o.complemento), 6); put(r, cP3, num(o.pagar), 6, colL(cTot) + r + '+' + colL(cP1) + r + '+' + colL(cP2) + r); }
    });
    var dayTot = days.slice(0, nd).map(function (x) { var s = 0, txt = false; ops.forEach(function (o) { var i = dayInfo(o, x, pay, hol); s += i.n; if (i.txt) txt = true; }); return { s: Math.round(s * 100) / 100, txt: txt }; });
    function colSum(c) { return n ? 'SUM(' + colL(c) + first + ':' + colL(c) + last + ')' : '0'; }
    put(tot, 0, 'TOTAL', 8); put(tot, cOps, d.total.operaciones, 9, colSum(cOps));
    days.slice(0, nd).forEach(function (x, j) { put(tot, cD0 + j, pay ? dayTot[j].s : ((d.total.fechas || {})[x] || 0), 10, pay && dayTot[j].txt ? undefined : colSum(cD0 + j)); });
    put(tot, cTot, d.total.costo, 10, colSum(cTot)); put(tot, cPct, n ? 1 : 0, 11, n ? colSum(cPct) : '0');
    if (pay) { put(tot, cP1, num(d.total.pagoDiasSinProd), 10, colSum(cP1)); put(tot, cP2, num(d.total.complemento), 10, colSum(cP2)); put(tot, cP3, num(d.total.pagar), 10, colSum(cP3)); }
    var lastRow1 = tot, m1x = [];
    if (pay) {
      var LG = [[24, 'Destajo', 'Se paga lo producido (monto en $).'], [25, 'Pago por día', 'Día sin producción autorizado o producción completada hasta el pago por día (monto en $).'], [26, 'Pendiente', 'Falta autorización del supervisor: por ahora se paga solo lo producido.'], [27, 'Falta / Permiso / Vacaciones…', 'Incidencia autorizada tal cual (motivo). El día no se paga; si hubo producción se muestra y se paga como destajo.'], [28, 'Festivo', 'Feriado validado: el día no se paga como pago por día.']];
      put(tot + 2, 0, 'LEYENDA DE COLORES', 12);
      LG.forEach(function (it, q) { var rr = tot + 3 + q; put(rr, 0, it[1], it[0]); put(rr, 1, it[2], 2); m1x.push('B' + rr + ':' + colL(Math.min(nCols - 1, 9)) + rr); });
      put(tot + 3 + LG.length, 0, 'TOTAL DESTAJO = lo producido · TOTAL A PAGAR = total destajo + días sin producción autorizados + complementos autorizados.', 2);
      m1x.push('A' + (tot + 3 + LG.length) + ':' + colL(nCols - 1) + (tot + 3 + LG.length));
    }
    var w1 = [34, 14].concat(days.slice(0, nd).map(function () { return 13.5; }), [16, 12], pay ? [17, 17, 16] : []);
    var m1 = [1, 2, 3].map(function (r) { return 'A' + r + ':' + colL(nCols - 1) + r; }).concat(m1x);
    var s1 = sheetXml(cells, { widths: w1, merges: m1, freeze: H, freezeCols: 1, heights: { 1: 30, 5: 34 } });

    /* ---- Hoja 2: Detalle por operación (fecha, operador, estilo, operación...) ---- */
    var c2 = [], r2 = 5;
    function put2(r, c, v, s, f) { c2.push({ r: r, c: c, v: v, s: s, f: f }); }
    for (var j = 0; j < 8; j++) put2(1, j, j ? null : 'DETALLE POR OPERACIÓN', 1);
    put2(2, 0, rango, 2); put2(3, 0, 'Generado: ' + now.toLocaleDateString('es-MX') + ' ' + now.toLocaleTimeString('es-MX'), 2);
    ['Fecha', 'Operador', 'Estilo', 'Operación', 'Costo unitario', 'Registros', 'Operaciones realizadas', 'Costo de destajo'].forEach(function (h, c) { put2(4, c, h, 3); });
    det.forEach(function (x) {
      put2(r2, 0, serial(x.fecha), 15); put2(r2, 1, x.personal, 4); put2(r2, 2, x.estilo, 4); put2(r2, 3, x.operacion, 4);
      put2(r2, 4, x.costoUnitario, 6); put2(r2, 5, x.registros, 5); put2(r2, 6, x.operaciones, 5); put2(r2, 7, x.costo, 6); r2++;
    });
    var l2 = r2 - 1, t2 = r2, sum2 = function (c) { return l2 >= 5 ? 'SUM(' + c + '5:' + c + l2 + ')' : '0'; };
    for (var q = 0; q < 5; q++) put2(t2, q, q ? null : 'TOTAL', 8);
    put2(t2, 5, d.total.registros, 9, sum2('F')); put2(t2, 6, d.total.operaciones, 9, sum2('G')); put2(t2, 7, d.total.costo, 10, sum2('H'));
    var s2 = sheetXml(c2, { widths: [13, 30, 12, 32, 15, 11, 22, 18], merges: ['A1:H1', 'A2:H2', 'A3:H3'], freeze: 4, filter: l2 >= 5 ? 'A4:H' + l2 : null, heights: { 1: 30, 4: 32 } });

    /* ---- Hoja 3 (solo con pago por día): incidencias del rango ---- */
    var s3 = '', inc = pay ? (d.pago.incidencias || []) : [];
    if (pay) {
      var c3 = [], r3 = 5;
      var put3 = function (r, c, v, s, f) { c3.push({ r: r, c: c, v: v, s: s, f: f }); };
      for (var j3 = 0; j3 < 8; j3++) put3(1, j3, j3 ? null : 'PAGO POR DÍA · INCIDENCIAS', 1);
      put3(2, 0, rango, 2); put3(3, 0, 'Generado: ' + now.toLocaleDateString('es-MX') + ' ' + now.toLocaleTimeString('es-MX'), 2);
      ['Fecha', 'Operador', 'Producido', 'Pago por día', 'Estado', 'Motivo de ausencia', 'Autorizó (supervisor)', 'Pago adicional al destajo'].forEach(function (h, c) { put3(4, c, h, 3); });
      inc.forEach(function (x) {
        put3(r3, 0, serial(x.fecha), 15); put3(r3, 1, x.personal, 4); put3(r3, 2, num(x.prod), 6); put3(r3, 3, num(x.pagoDia), 6);
        put3(r3, 4, x.estado === 'AUS' ? 'Ausencia · ' + (x.motivo || '') + ' (no se paga)' : (ESTADO[x.estado] || x.estado), { DIA: 25, COMP: 25, PEND: 26, AUS: 27 }[x.estado] || 4); put3(r3, 5, x.motivo || '', 4); put3(r3, 6, x.autoriza || '', 4); put3(r3, 7, adicional(x), 6); r3++;
      });
      var l3 = r3 - 1, t3 = r3;
      for (var q3 = 0; q3 < 7; q3++) put3(t3, q3, q3 ? null : 'TOTAL', 8);
      put3(t3, 7, num(d.total.pagoDiasSinProd) + num(d.total.complemento), 10, l3 >= 5 ? 'SUM(H5:H' + l3 + ')' : '0');
      s3 = sheetXml(c3, { widths: [13, 30, 14, 15, 30, 20, 24, 24], merges: ['A1:H1', 'A2:H2', 'A3:H3'], freeze: 4, filter: l3 >= 5 ? 'A4:H' + l3 : null, heights: { 1: 30, 4: 34 } });
    }

    var files = [
      { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' + (pay ? '<Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' : '') + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets><sheet name="Destajo por operador" sheetId="1" r:id="rId1"/><sheet name="Detalle por operación" sheetId="2" r:id="rId2"/>' + (pay ? '<sheet name="Pago por día" sheetId="3" r:id="rId4"/>' : '') + '</sheets>' + (l2 >= 5 ? '<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="1" hidden="1">\'Detalle por operación\'!$A$4:$H$' + l2 + '</definedName></definedNames>' : '') + '</workbook>' },
      { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' + (pay ? '<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>' : '') + '</Relationships>' },
      { name: 'xl/styles.xml', data: STYLES },
      { name: 'xl/worksheets/sheet1.xml', data: s1 },
      { name: 'xl/worksheets/sheet2.xml', data: s2 }
    ];
    if (pay) files.push({ name: 'xl/worksheets/sheet3.xml', data: s3 });
    return zip(files);
  }

  function download(bytes, name, type) {
    var blob = new Blob([bytes], { type: type }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  function fname(d, ext) { return 'JV Destajo ' + d.desde + ' a ' + d.hasta + '.' + ext; }

  /* ---------- PDF (misma estructura que el Informe Producción Costura) ---------- */

  function buildPdf(jsPDF, logo, d) {
    var p = new Pdf(jsPDF, logo), doc = p.doc, M = p.M, W = p.W, H = p.H;
    var ops = d.operadores || [], t = d.total || {};
    var title = 'Informe de Destajo', pay = payOn(d);
    var rango = weekLabel(d) + ' · Rango de fechas: ' + dmy(d.desde) + ' - ' + dmy(d.hasta);
    var days = dayList(d.desde, d.hasta), nd = days.length <= MAXPDF ? days.length : 0;
    var cents = nd <= 9, fm = function (v) { return v == null || v === '' ? '' : (cents ? money.format(v) : '$' + nf.format(Math.round(v))); };
    var tw = W - 2 * M, nameW = 150, opsW = 66, totW = 78, pctW = 46, payW = pay ? 78 : 0;
    var dateW = nd ? (tw - nameW - opsW - totW - pctW - payW) / nd : 0;
    if (!nd) { nameW = tw - opsW - totW - pctW - payW; }
    var cols = [{ x: M, w: nameW }, { x: M + nameW, w: opsW, right: 1 }], x = M + nameW + opsW;
    for (var k = 0; k < nd; k++) { cols.push({ x: x, w: dateW, right: 1 }); x += dateW; }
    cols.push({ x: x, w: totW, right: 1 }); cols.push({ x: x + totW, w: pctW, right: 1 });
    if (pay) cols.push({ x: x + totW + pctW, w: payW, right: 1 });
    var head = ['Operador', 'Operaciones'].concat(days.slice(0, nd).map(function (z) { return dowOf(z).toUpperCase() + ' ' + shortDate(z); }), ['Total destajo', '% costo'].concat(pay ? ['A pagar'] : []));
    /* Cada celda de día muestra lo que se paga, con color: verde destajo · azul pago por día · ámbar pendiente · rojo incidencia autorizada (motivo) · morado festivo */
    var hol = pay ? (d.pago.feriados || {}) : {};
    var FILL = { dest: '#e3f4e8', dia: '#dcebfa', pend: '#fff1cc', aus: '#f9d9d5', fest: '#e8ddf5', festp: '#e8ddf5' };
    var INK = { aus: '#9b2c20', fest: '#5b3a8c', festp: '#5b3a8c' };
    function dayTxt(o, z) {
      var i = dayInfo(o, z, pay, hol);
      if (i.k === 'aus') { var m = i.v; if (m.length * (nd > 9 ? 3.4 : 4.4) > dateW - 8) m = MOT_ABR[m] || m.slice(0, 4) + '.'; return m + (i.prod && nd <= 9 ? ' ' + fm(i.prod) : ''); }
      if (i.txt) return i.v;
      return i.v == null ? '' : fm(i.v);
    }
    var dayK = function (o, z) { return dayInfo(o, z, pay, hol).k; };
    var rows = ops.map(function (o) {
      return [o.personal, nf.format(o.operaciones)].concat(days.slice(0, nd).map(function (z) { return dayTxt(o, z); }), [fm(o.costo), (t.costo ? o.costo * 100 / t.costo : 0).toFixed(1) + '%'], pay ? [fm(num(o.pagar))] : []);
    });
    var dayTotals = days.slice(0, nd).map(function (z) { var s = 0; ops.forEach(function (o) { s += dayInfo(o, z, pay, hol).n; }); return pay ? s : ((t.fechas || {})[z] || 0); });
    var totalRow = ['TOTAL GENERAL', nf.format(num(t.operaciones))].concat(dayTotals.map(function (v) { return fm(v); }), [fm(num(t.costo)), ops.length ? '100.0%' : '0.0%'], pay ? [fm(num(t.pagar))] : []);

    var rowH = 17, bottom = H - 44, legH = pay ? 30 : 0, i = 0, page = 0, y;
    var fs = nd > 9 ? 6.5 : 8;
    function cell(txt, c, yy) { doc.text(p.fit(txt, c.w - 8), c.right ? c.x + c.w - 4 : c.x + 4, yy + 11.5, { align: c.right ? 'right' : 'left' }); }
    do {
      if (page) doc.addPage();
      p.header(title, rango);
      y = 96;
      p.color(C.text); p.font(11, true); doc.text('Destajo por operador' + (page ? ' (continuación)' : ''), M, y); y += 8;
      p.fill('#0d3b36'); doc.rect(M, y, tw, rowH + 5, 'F'); p.color('#ffffff'); p.font(nd > 9 ? 6 : 7.2, true);
      if (cols[nd + 2]) { p.fill('#b26a00'); doc.rect(cols[nd + 2].x, y, cols[nd + 2].w, rowH + 5, 'F'); }
      head.forEach(function (h, k) { var c = cols[k]; doc.text(p.fit(h.toUpperCase(), c.w - 6), c.right ? c.x + c.w - 4 : c.x + 4, y + 14, { align: c.right ? 'right' : 'left' }); });
      y += rowH + 5; var n = 0;
      while (i < rows.length && y + rowH <= bottom - (i === rows.length - 1 ? rowH + legH : 0)) {
        if (n % 2) { p.fill('#f3f7f6'); doc.rect(M, y, tw, rowH, 'F'); }
        p.color(C.text); p.font(fs, false);
        var ro = ops[i];
        rows[i].forEach(function (v, k) {
          if (pay && k >= 2 && k < 2 + nd) { var kk = dayK(ro, days[k - 2]); if (FILL[kk]) { p.fill(FILL[kk]); doc.rect(cols[k].x, y, cols[k].w, rowH, 'F'); } p.color(INK[kk] || C.text); p.font(fs, kk === 'aus' || kk === 'fest'); cell(v, cols[k], y); p.color(C.text); p.font(fs, false); }
          else cell(v, cols[k], y);
        });
        y += rowH; i++; n++;
      }
      if (i >= rows.length) {
        p.fill('#eaf1ef'); doc.rect(M, y, tw, rowH, 'F'); p.color(C.text); p.font(fs, true);
        totalRow.forEach(function (v, k) { cell(v, cols[k], y); });
        y += rowH; p.stroke(C.line); doc.setLineWidth(0.6); doc.line(M, y, W - M, y);
        if (pay) {
          var LG = nd ? [['#e3f4e8', 'Destajo (producido)'], ['#dcebfa', 'Pago por día / complemento autorizado'], ['#fff1cc', 'Pendiente de autorización (se paga lo producido)'], ['#f9d9d5', 'Incidencia autorizada: Falta, Permiso, Vacaciones… (no se paga)'], ['#e8ddf5', 'Festivo']] : [];
          var lx = M; p.font(6.8, false);
          LG.forEach(function (it) { p.fill(it[0]); p.stroke('#9aa8a5'); doc.setLineWidth(0.3); doc.rect(lx, y + 5, 9, 9, 'FD'); p.color(C.muted); doc.text(it[1], lx + 13, y + 12.5); lx += 13 + doc.getTextWidth(it[1]) + 14; });
          p.color(C.muted); p.font(6.8, false); doc.text('Total destajo = lo producido · A pagar = total destajo + días sin producción autorizados + complementos autorizados. Los feriados validados y las ausencias no se pagan como pago por día.', M, y + (nd ? 26 : 12));
        }
      }
      page++;
    } while (i < rows.length);

    var now = new Date();
    p.footers(now.toLocaleDateString('es-MX') + ', ' + now.toLocaleTimeString('es-MX'));
    return doc;
  }

  /* ---------- Interfaz ---------- */

  var S = { data: null };

  function g(id) { return document.getElementById(id); }
  function iso(dt) { return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0'); }
  function msg(t, ok) { if (typeof show === 'function') show(t, ok); }
  function pin() { return window.JVGate ? JVGate.pin() : ''; }
  function badPin(e) { if (/PIN de Gerencia|no está configurado/i.test(e.message) && window.JVGate) { JVGate.lock(e.message); return true; } return false; }

  function dayCell(o, z, on, hol) {
    var v = (o.fechas || {})[z], e = on && o.dias ? o.dias[z] : null, mon = function (x) { return x == null ? '' : money.format(x); };
    if (!e) return (on && hol && hol[z] && !num(v)) ? '<td class="num" title="Feriado validado: ' + esc(hol[z]) + '"><span class="mk-fest">Festivo</span></td>' : '<td class="num">' + mon(v) + '</td>';
    if (e.estado === 'DIA') return '<td class="num" title="Día sin producción: pago autorizado por ' + esc(e.autoriza || '') + '"><span class="mk-dia">' + money.format(e.pago) + ' <small>día</small></span></td>';
    if (e.estado === 'COMP') return '<td class="num" title="Producido ' + money.format(e.prod) + ' + complemento ' + money.format(e.complemento) + ' (autorizó ' + esc(e.autoriza || '') + ')"><span class="mk-comp">' + money.format(e.pago) + ' <small>compl.</small></span></td>';
    if (e.estado === 'PEND') return '<td class="num" title="' + (e.prod ? 'Producción menor al pago por día' : 'Día sin producción') + ': pendiente de autorización del supervisor"><span class="mk-pend">' + money.format(e.prod) + ' <small>pend.</small></span></td>';
    return '<td class="num" title="Ausencia: ' + esc(e.motivo || '') + (e.autoriza ? ' (registró ' + esc(e.autoriza) + ')' : '') + '. No se paga el día"><span class="mk-aus">' + (e.prod ? mon(e.prod) + ' ' : '') + '<small>' + esc(e.motivo || 'aus.') + '</small></span></td>';
  }

  function renderData(d) {
    S.data = d;
    var t = d.total, ops = d.operadores, days = dayList(d.desde, d.hasta), nd = days.length <= MAXCOLS ? days.length : 0, on = payOn(d), hol = on ? (d.pago.feriados || {}) : {};
    g('dz-k-costo').textContent = money.format(t.costo);
    g('dz-k-ops').textContent = nf.format(t.operaciones);
    g('dz-k-reg').textContent = nf.format(t.registros);
    g('dz-k-opr').textContent = nf.format(t.operadores);
    g('dz-k-pagar-box').hidden = !on; g('dz-k-pagar').textContent = money.format(num(t.pagar));
    g('dz-k-costo').closest('.dz-kpis').classList.toggle('five', on);
    var mon = function (v) { return v == null ? '' : money.format(v); };
    g('dz-head').innerHTML = '<th>OPERADOR</th><th class="num">OPERACIONES</th>' + days.slice(0, nd).map(function (z) {
      return '<th class="num dz-dh' + (hol[z] ? ' dz-hol' : '') + '"' + (hol[z] ? ' title="Feriado validado: ' + esc(hol[z]) + '"' : '') + '>' + dowOf(z).toUpperCase() + '<br>' + shortDate(z) + '</th>';
    }).join('') + '<th class="num dz-tot">TOTAL DESTAJO</th><th class="num">% DEL COSTO</th>' + (on ? '<th class="num">A PAGAR</th>' : '');
    g('dz-rows').innerHTML = ops.map(function (o) {
      var pct = t.costo ? o.costo * 100 / t.costo : 0;
      return '<tr><td><b>' + esc(o.personal) + '</b></td><td class="num">' + nf.format(o.operaciones) + '</td>' +
        days.slice(0, nd).map(function (z) { return dayCell(o, z, on, hol); }).join('') +
        '<td class="num"><b>' + money.format(o.costo) + '</b></td><td class="num">' + pct.toFixed(1) + '%</td>' + (on ? '<td class="num dz-pay"><b>' + money.format(num(o.pagar)) + '</b></td>' : '') + '</tr>';
    }).join('');
    g('dz-foot').innerHTML = '<td><b>TOTAL GENERAL</b></td><td class="num"><b>' + nf.format(t.operaciones) + '</b></td>' +
      days.slice(0, nd).map(function (z) { return '<td class="num"><b>' + money.format((t.fechas || {})[z] || 0) + '</b></td>'; }).join('') +
      '<td class="num"><b>' + money.format(t.costo) + '</b></td><td class="num"><b>' + (ops.length ? '100.0%' : '0.0%') + '</b></td>' + (on ? '<td class="num"><b>' + money.format(num(t.pagar)) + '</b></td>' : '');
    g('dz-empty').hidden = !!ops.length;
    g('dz-range').textContent = dmy(d.desde) + ' - ' + dmy(d.hasta);
    g('dz-note').hidden = !!nd;
    payNote(d, on);
    renderInc(d, on);
  }

  /** Aviso sobre el estado del pago por día (para saber por qué no aparece, o si falta actualizar Apps Script). */
  function payNote(d, on) {
    var n = g('dz-pay-note'), txt = '', err = false, p = d.pago;
    if (!p) { txt = 'Pago por día no disponible: falta actualizar Destajo.gs y PagoDia.gs en Apps Script y publicar una Nueva versión. Mientras tanto se muestra solo el destajo producido.'; err = true; }
    else if (p.error) { txt = 'No se pudo calcular el pago por día: ' + p.error; err = true; }
    else if (p.omitido) { txt = 'El rango supera 400 días: el pago por día no se calcula. Elige un rango menor.'; }
    else if (!p.configurado) { txt = 'Pago por día sin configurar: captura el monto en Administración › Personal.'; }
    n.hidden = !txt || on; n.textContent = txt; n.classList.toggle('err', err);
  }

  /* ---------- Pago por día: incidencias (ausencias y autorizaciones del supervisor) ---------- */

  function renderInc(d, on) {
    var box = g('dz-inc');
    box.hidden = !on;
    if (!on) return;
    var all = d.pago.incidencias || [], motivos = d.pago.motivos || [];
    renderFilters(all);
    var list = incFiltered(all);
    var opts = '<option value="">Motivo…</option>' + motivos.map(function (m) { return '<option>' + esc(m) + '</option>'; }).join('');
    g('dz-inc-rows').innerHTML = list.map(function (x) {
      var cls = x.estado.toLowerCase(), act;
      var key = 'data-f="' + esc(x.fecha) + '" data-p="' + esc(x.personal) + '"';
      if (x.estado === 'DIA') act = '<div class="inc-act"><span class="inc-note">Autorizó ' + esc(x.autoriza) + '</span><button class="secondary small" data-a="quitar" ' + key + ' type="button">Quitar autorización</button></div>';
      else if (x.estado === 'PEND' && !num(x.prod)) act = '<div class="inc-act"><button class="primary small" data-a="comp" ' + key + ' type="button">Autorizar pago del día</button><select class="inc-mot" aria-label="Motivo de ausencia">' + opts + '</select><button class="secondary small" data-a="aus" ' + key + ' type="button">Registrar ausencia</button></div>';
      else if (x.estado === 'PEND') act = '<div class="inc-act"><button class="primary small" data-a="comp" ' + key + ' type="button">Autorizar pago del día</button><span class="inc-note">Se paga solo lo producido</span></div>';
      else if (x.estado === 'AUS') act = '<div class="inc-act"><span class="inc-note"><b>' + esc(x.motivo) + '</b> · registró ' + esc(x.autoriza) + '</span><button class="secondary small" data-a="quitar" ' + key + ' type="button">Quitar ausencia</button></div>';
      else act = '<div class="inc-act"><span class="inc-note">Autorizó ' + esc(x.autoriza) + '</span><button class="secondary small" data-a="quitar" ' + key + ' type="button">Quitar autorización</button></div>';
      return '<tr><td>' + dmy(x.fecha) + ' <span class="inc-note">' + dowOf(x.fecha) + '</span></td><td><b>' + esc(x.personal) + '</b></td><td class="num">' + money.format(num(x.prod)) + '</td><td class="num">' + money.format(num(x.pagoDia)) + '</td><td><span class="st ' + cls + '">' + esc(ESTADO[x.estado] || x.estado) + '</span></td><td>' + act + '</td></tr>';
    }).join('');
    g('dz-inc-empty').textContent = all.length ? 'Ningún renglón coincide con los filtros.' : 'Sin incidencias en el rango.';
    g('dz-inc-empty').hidden = !!list.length;
    updateBulk(all, list);
  }

  /* ---------- Filtros del panel: operador, día y estado ---------- */

  function incFiltered(all) {
    var p = g('dz-f-p').value, f = g('dz-f-d').value, e = g('dz-f-e').value;
    return all.filter(function (x) {
      if (p && x.personal !== p) return false;
      if (f && x.fecha !== f) return false;
      if (e === 'PEND') return x.estado === 'PEND';
      if (e === 'OK') return x.estado === 'DIA' || x.estado === 'COMP';
      if (e === 'AUS') return x.estado === 'AUS';
      return true;
    });
  }

  /** Llena las listas de operador y día con lo que hay en el rango, conservando la selección si sigue existiendo. */
  function renderFilters(all) {
    var sp = g('dz-f-p'), sd = g('dz-f-d'), kp = sp.value, kd = sd.value, byP = {}, byD = {}, pend = 0;
    all.forEach(function (x) {
      byP[x.personal] = (byP[x.personal] || 0) + (x.estado === 'PEND' ? 1 : 0);
      byD[x.fecha] = (byD[x.fecha] || 0) + (x.estado === 'PEND' ? 1 : 0);
      if (x.estado === 'PEND') pend++;
    });
    var names = Object.keys(byP).sort(function (a, b) { return a.localeCompare(b, 'es'); });
    var days = Object.keys(byD).sort();
    sp.innerHTML = '<option value="">Todos los operadores</option>' + names.map(function (n) { return '<option value="' + esc(n) + '">' + esc(n) + (byP[n] ? ' (' + byP[n] + ' pend.)' : '') + '</option>'; }).join('');
    sd.innerHTML = '<option value="">Todos los días</option>' + days.map(function (z) { return '<option value="' + esc(z) + '">' + dowOf(z) + ' ' + dmy(z) + (byD[z] ? ' (' + byD[z] + ' pend.)' : '') + '</option>'; }).join('');
    if (kp && byP[kp] !== undefined) sp.value = kp;
    if (kd && byD[kd] !== undefined) sd.value = kd;
  }

  /** Botón "Autorizar N pendientes": actúa sobre los pendientes que cumplen el filtro de operador y día. */
  function updateBulk(all, list) {
    var n = pendientes().length;
    g('dz-bulk-go').disabled = !n;
    g('dz-bulk-go').textContent = n ? 'Autorizar ' + n + (n === 1 ? ' pendiente' : ' pendientes') : 'Autorizar pendientes';
    g('dz-bulk-n').textContent = 'Mostrando ' + list.length + ' de ' + all.length + ' días' + (n ? ' · se paga el pago por día completo en cada día autorizado.' : ' · sin pendientes en este filtro.');
  }

  function incRefresh() {
    var d = S.data; if (!d || !d.pago) return;
    renderInc(d, true);
  }

  /** Pendientes del filtro actual (operador y día; el filtro de estado solo afecta lo que se muestra). */
  function pendientes() {
    var p = g('dz-f-p').value, f = g('dz-f-d').value, list = (S.data && S.data.pago && S.data.pago.incidencias) || [];
    return list.filter(function (x) { return x.estado === 'PEND' && (!p || x.personal === p) && (!f || x.fecha === f); });
  }

  /* ---------- Ventana central: pide el supervisor que autoriza ---------- */

  var MODAL = { done: null };

  function closeModal(val) {
    g('dz-modal').hidden = true;
    var d = MODAL.done; MODAL.done = null;
    if (d) d(val);
  }

  /** Muestra la ventana al centro. o: { title, html, okText, motivo (true = pide motivo), motivos[], motivoSel }. Resuelve { sup, motivo } o null. */
  function askSup(o) {
    return new Promise(function (resolve) {
      if (MODAL.done) closeModal(null);
      g('dz-m-title').textContent = o.title;
      g('dz-m-sum').innerHTML = o.html;
      g('dz-m-ok').textContent = o.okText || 'Confirmar';
      g('dz-m-err').textContent = '';
      var mb = g('dz-m-mot-box');
      mb.hidden = !o.motivo;
      if (o.motivo) {
        g('dz-m-mot').innerHTML = '<option value="">Selecciona el motivo…</option>' + (o.motivos || []).map(function (m) { return '<option>' + esc(m) + '</option>'; }).join('');
        g('dz-m-mot').value = o.motivoSel || '';
      }
      var saved = ''; try { saved = sessionStorage.getItem('jv_sup') || ''; } catch (e) {}
      g('dz-m-sup').value = saved;
      MODAL.done = resolve;
      g('dz-modal').hidden = false;
      setTimeout(function () { var f = (o.motivo && !g('dz-m-mot').value) ? g('dz-m-mot') : g('dz-m-sup'); f.focus(); if (f === g('dz-m-sup')) f.select(); }, 30);
    });
  }

  function modalOk() {
    var sup = g('dz-m-sup').value.trim(), withMot = !g('dz-m-mot-box').hidden, mot = withMot ? g('dz-m-mot').value : '';
    if (withMot && !mot) { g('dz-m-err').textContent = 'Selecciona el motivo de la ausencia.'; g('dz-m-mot').focus(); return; }
    if (sup.length < 2) { g('dz-m-err').textContent = 'Escribe el nombre del supervisor que autoriza.'; g('dz-m-sup').focus(); return; }
    try { sessionStorage.setItem('jv_sup', sup); } catch (e) {}
    closeModal({ sup: sup, motivo: mot });
  }

  function bulkAuthorize() {
    var items = pendientes(), who = g('dz-f-p').value, dia = g('dz-f-d').value;
    if (!items.length) { msg('No hay días pendientes para autorizar.', false); return; }
    if (items.length > 500) { msg('Máximo 500 días por autorización. Autoriza por persona o reduce el rango.', false); return; }
    var extra = items.reduce(function (s, x) { return s + num(x.pagoDia) - num(x.prod); }, 0);
    askSup({
      title: 'Autorizar ' + items.length + (items.length === 1 ? ' día pendiente' : ' días pendientes'),
      html: '<b>' + esc(who || 'Todos los operadores') + '</b> · ' + (dia ? dowOf(dia) + ' ' + dmy(dia) : dmy(S.data.desde) + ' - ' + dmy(S.data.hasta)) + '<br>Se pagará el pago por día completo en cada uno.<br>Pago adicional al destajo: <b>' + money.format(extra) + '</b>',
      okText: 'Autorizar ' + items.length
    }).then(function (r) {
      if (!r) return;
      var btn = g('dz-bulk-go'); btn.disabled = true;
      req0('saveIncidenciasLote', { gpin: pin(), autoriza: r.sup, items: items.map(function (x) { return { fecha: x.fecha, personal: x.personal }; }) }, true).then(function (res) {
        if (typeof logChange === 'function') logChange('saveIncidenciasLote', { autoriza: r.sup, personal: who || 'TODOS', dia: dia || 'TODOS', dias: res.autorizados, desde: S.data.desde, hasta: S.data.hasta });
        return query().then(function (ok) { if (ok) msg('Pago del día autorizado en ' + res.autorizados + (res.autorizados === 1 ? ' día' : ' días') + (res.omitidos ? ' (' + res.omitidos + ' omitidos)' : '') + '.', true); });
      }).catch(function (e) { if (!badPin(e)) msg(e.message, false); btn.disabled = false; });
    });
  }

  function incAction(btn) {
    var a = btn.dataset.a, fecha = btn.dataset.f, personal = btn.dataset.p;
    var it = ((S.data && S.data.pago && S.data.pago.incidencias) || []).filter(function (x) { return x.fecha === fecha && x.personal === personal; })[0] || { prod: 0, pagoDia: 0 };
    var tipo = a === 'aus' ? 'AUSENCIA' : (a === 'comp' ? 'COMPLEMENTO' : '');
    var who = '<b>' + esc(personal) + '</b> · ' + dmy(fecha) + ' ' + dowOf(fecha) + '<br>';
    var o;
    if (a === 'comp') o = { title: 'Autorizar pago del día', okText: 'Autorizar', html: who + (num(it.prod) ? 'Producido ' + money.format(num(it.prod)) + ' + complemento ' + money.format(num(it.pagoDia) - num(it.prod)) + ' = <b>' + money.format(num(it.pagoDia)) + '</b>' : 'Día sin producción: se pagará el pago por día de <b>' + money.format(num(it.pagoDia)) + '</b>') };
    else if (a === 'aus') { var sel = btn.parentNode.querySelector('.inc-mot'); o = { title: 'Registrar ausencia', okText: 'Registrar ausencia', html: who + 'No se pagará el día.', motivo: true, motivos: (S.data.pago && S.data.pago.motivos) || [], motivoSel: sel ? sel.value : '' }; }
    else o = { title: it.estado === 'AUS' ? 'Quitar ausencia' : 'Quitar autorización', okText: 'Quitar', html: who + 'El día volverá a <b>pendiente de autorización</b> y no se pagará hasta que se autorice de nuevo.' };
    askSup(o).then(function (r) {
      if (!r) return;
      btn.disabled = true;
      req0('saveIncidencia', { gpin: pin(), fecha: fecha, personal: personal, tipo: tipo, motivo: r.motivo, autoriza: r.sup }, true).then(function () {
        if (typeof logChange === 'function') logChange('saveIncidencia', { fecha: fecha, personal: personal, tipo: tipo || 'QUITAR', motivo: r.motivo, autoriza: r.sup });
        return query().then(function (ok) { if (ok) msg(tipo === 'AUSENCIA' ? 'Ausencia registrada: no se paga el día.' : (tipo === 'COMPLEMENTO' ? 'Pago del día autorizado.' : 'Incidencia quitada: el día quedó pendiente.'), true); });
      }).catch(function (e) { if (!badPin(e)) msg(e.message, false); btn.disabled = false; });
    });
  }

  function query() {
    var desde = g('dz-desde').value, hasta = g('dz-hasta').value;
    if (!desde || !hasta) { msg('Selecciona la fecha desde y la fecha hasta.', false); return Promise.resolve(false); }
    if (desde > hasta) { msg('La fecha desde no puede ser posterior a la fecha hasta.', false); return Promise.resolve(false); }
    g('dz-go').disabled = true;
    return req('destajo', { gpin: pin(), fechaDesde: desde, fechaHasta: hasta }).then(function (r) {
      if (!r.destajo.detalleDia || !r.destajo.total.fechas) { msg('Falta actualizar Destajo.gs en Apps Script (Nueva versión): la respuesta no trae el detalle por fecha.', false); return false; }
      renderData(r.destajo); msg('Consulta lista.', true); return true;
    }).catch(function (e) {
      if (!badPin(e)) msg(e.message, false);
      return false;
    }).then(function (ok) { g('dz-go').disabled = false; return ok; });
  }

  function exportXlsx() {
    if (!S.data) return msg('Primero consulta un rango de fechas.', false);
    try { download(buildXlsx(S.data), fname(S.data, 'xlsx'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); msg('Excel generado.', true); }
    catch (e) { msg('No fue posible generar el Excel: ' + e.message, false); }
  }

  function exportPdf() {
    if (!S.data) return msg('Primero consulta un rango de fechas.', false);
    var jsPDF = window.jspdf && window.jspdf.jsPDF;
    if (!jsPDF) return msg('No se pudo cargar la librería de PDF. Revisa tu conexión a internet e intenta de nuevo.', false);
    var b = g('dz-pdf'), old = b.textContent; b.disabled = true; b.textContent = 'Generando PDF…';
    loadLogo().then(function (logo) { buildPdf(jsPDF, logo, S.data).save(fname(S.data, 'pdf')); msg('PDF generado.', true); })
      .catch(function (e) { msg('No fue posible generar el PDF: ' + (e && e.message ? e.message : e), false); })
      .then(function () { b.disabled = false; b.textContent = old; });
  }

  /* ---------- Historial de cambios (por IP) ---------- */

  function renderHist(h) {
    g('hs-rows').innerHTML = h.registros.map(function (r) {
      return '<tr><td>' + dmy(r.fecha) + ' ' + esc(r.hora) + '</td><td><b>' + esc(r.ip) + '</b></td><td>' + esc(r.modulo) + '</td><td>' + esc(r.accion) + '</td><td style="word-break:break-word">' + esc(r.detalle) + '</td></tr>';
    }).join('');
    g('hs-empty').hidden = !!h.registros.length;
    g('hs-count').textContent = h.total > h.registros.length ? h.registros.length + ' de ' + nf.format(h.total) + ' cambios' : nf.format(h.total) + ' cambios';
    var cur = g('hs-ip').value;
    g('hs-ips').innerHTML = (h.ips || []).map(function (x) { return '<option value="' + esc(x) + '">'; }).join('');
    g('hs-ip').value = cur;
  }

  function histQuery() {
    var desde = g('hs-desde').value, hasta = g('hs-hasta').value;
    if (desde && hasta && desde > hasta) return msg('La fecha desde no puede ser posterior a la fecha hasta.', false);
    g('hs-go').disabled = true;
    return req('history', { gpin: pin(), ip: g('hs-ip').value.trim(), fechaDesde: desde, fechaHasta: hasta }).then(function (r) { renderHist(r.historial); })
      .catch(function (e) { if (!badPin(e)) msg(e.message, false); })
      .then(function () { g('hs-go').disabled = false; });
  }

  function init() {
    var now = new Date();
    /* Semana ISO (lunes a domingo): lista de las últimas 26 semanas; por defecto, la semana anterior a hoy */
    var dow = (now.getDay() + 6) % 7, mon0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow);
    function isoWeek(dt) { var x = new Date(Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate())); x.setUTCDate(x.getUTCDate() + 4 - (x.getUTCDay() || 7)); var y0 = new Date(Date.UTC(x.getUTCFullYear(), 0, 1)); return Math.ceil(((x - y0) / 86400000 + 1) / 7); }
    var opts = ['<option value="">Rango personalizado</option>'];
    for (var w = 0; w < 26; w++) {
      var m = new Date(mon0.getFullYear(), mon0.getMonth(), mon0.getDate() - 7 * w), s = new Date(m.getFullYear(), m.getMonth(), m.getDate() + 6);
      opts.push('<option value="' + iso(m) + '|' + iso(s) + '">Semana ' + isoWeek(m) + ' · ' + dmy(iso(m)) + ' - ' + dmy(iso(s)) + (w === 0 ? ' (actual)' : '') + '</option>');
    }
    g('dz-sem').innerHTML = opts.join('');
    g('dz-sem').selectedIndex = 2;   /* semana anterior */
    var sel = g('dz-sem').value.split('|'); g('dz-desde').value = sel[0]; g('dz-hasta').value = sel[1];
    g('dz-sem').addEventListener('change', function () { var v = g('dz-sem').value; if (!v) return; var q = v.split('|'); g('dz-desde').value = q[0]; g('dz-hasta').value = q[1]; if (pin()) query(); });
    ['dz-desde', 'dz-hasta'].forEach(function (id) { g(id).addEventListener('change', function () { g('dz-sem').value = ''; }); });
    g('dz-go').addEventListener('click', query);
    g('dz-m-ok').addEventListener('click', modalOk);
    g('dz-m-cancel').addEventListener('click', function () { closeModal(null); });
    g('dz-modal').addEventListener('mousedown', function (ev) { if (ev.target === g('dz-modal')) closeModal(null); });
    g('dz-modal').addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { ev.preventDefault(); closeModal(null); } else if (ev.key === 'Enter' && ev.target.tagName !== 'BUTTON') { ev.preventDefault(); modalOk(); } });
    ['dz-f-p', 'dz-f-d', 'dz-f-e'].forEach(function (id) { g(id).addEventListener('change', incRefresh); });
    g('dz-f-clear').addEventListener('click', function () { g('dz-f-p').value = ''; g('dz-f-d').value = ''; g('dz-f-e').value = ''; incRefresh(); });
    g('dz-bulk-go').addEventListener('click', bulkAuthorize);
    g('dz-inc-rows').addEventListener('click', function (ev) { var b = ev.target.closest && ev.target.closest('button[data-a]'); if (b && !b.disabled) incAction(b); });
    g('dz-xlsx').addEventListener('click', exportXlsx);
    g('dz-pdf').addEventListener('click', exportPdf);
    g('hs-go').addEventListener('click', histQuery);
    g('hs-clear').addEventListener('click', function () { g('hs-ip').value = ''; g('hs-desde').value = ''; g('hs-hasta').value = ''; histQuery(); });
  }

  window.Destajo = { init: init, open: function () { if (!S.data) query(); }, reset: function () { S.data = null; }, _buildXlsx: buildXlsx };
  window.Historial = { open: histQuery };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
