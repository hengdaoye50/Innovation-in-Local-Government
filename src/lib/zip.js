/**
 * 浏览器端打 ZIP（store，不压缩）。
 *
 * 为什么不在服务端打：Functions 的 CPU 限额撑不住几百 MB 附件的压缩，
 * 而附件本来就是原样存取的通道；docx / pdf 自身已是压缩格式，再 deflate 收益很小。
 * 这里只做最小实现：UTF-8 文件名、单文件 ≤ 4GB、条目数 ≤ 65535，够课程留档用。
 */

const encoder = new TextEncoder();

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** DOS 时间只到 2 秒精度，年份从 1980 起；超界的日期夹回可用范围，别让整个包坏掉 */
function dosStamp(date) {
  const value = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const year = Math.min(2107, Math.max(1980, value.getFullYear()));
  const time =
    (value.getHours() << 11) | (value.getMinutes() << 5) | Math.floor(value.getSeconds() / 2);
  const day = ((year - 1980) << 9) | ((value.getMonth() + 1) << 5) | value.getDate();
  return { time, day };
}

export function createZip() {
  const parts = [];
  const entries = [];
  let offset = 0;

  /**
   * @param {string} name 包内路径，用 / 分隔；同名会各自成为独立条目
   * @param {Uint8Array|ArrayBuffer} content
   * @param {{date?: Date}} [options]
   */
  function add(name, content, { date } = {}) {
    const data = content instanceof Uint8Array ? content : new Uint8Array(content);
    const nameBytes = encoder.encode(name);
    const crc = crc32(data);
    const { time, day } = dosStamp(date);

    const header = new Uint8Array(30 + nameBytes.length);
    const view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true); // 本地文件头签名
    view.setUint16(4, 20, true); // 解压所需版本 2.0
    view.setUint16(6, 0x0800, true); // bit 11：文件名是 UTF-8
    view.setUint16(8, 0, true); // 0 = store
    view.setUint16(10, time, true);
    view.setUint16(12, day, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, data.length, true);
    view.setUint32(22, data.length, true);
    view.setUint16(26, nameBytes.length, true);
    view.setUint16(28, 0, true);
    header.set(nameBytes, 30);

    if (offset + header.length + data.length > 0xffffffff) {
      throw new Error("打包内容超过 4GB，请分批导出");
    }
    entries.push({ nameBytes, crc, size: data.length, offset, time, day });
    parts.push(header, data);
    offset += header.length + data.length;
  }

  function blob() {
    if (entries.length > 0xffff) throw new Error("文件太多，超过一个 ZIP 的条目上限");

    const central = [];
    let centralSize = 0;
    for (const entry of entries) {
      const head = new Uint8Array(46 + entry.nameBytes.length);
      const view = new DataView(head.buffer);
      view.setUint32(0, 0x02014b50, true); // 中央目录签名
      view.setUint16(4, 20, true); // version made by
      view.setUint16(6, 20, true); // version needed
      view.setUint16(8, 0x0800, true);
      view.setUint16(10, 0, true);
      view.setUint16(12, entry.time, true);
      view.setUint16(14, entry.day, true);
      view.setUint32(16, entry.crc, true);
      view.setUint32(20, entry.size, true);
      view.setUint32(24, entry.size, true);
      view.setUint16(28, entry.nameBytes.length, true);
      view.setUint16(30, 0, true); // extra
      view.setUint16(32, 0, true); // comment
      view.setUint16(34, 0, true); // 磁盘号
      view.setUint16(36, 0, true); // 内部属性
      view.setUint32(38, 0, true); // 外部属性
      view.setUint32(42, entry.offset, true);
      head.set(entry.nameBytes, 46);
      central.push(head);
      centralSize += head.length;
    }

    const end = new Uint8Array(22);
    const view = new DataView(end.buffer);
    view.setUint32(0, 0x06054b50, true); // 中央目录结束记录
    view.setUint16(4, 0, true);
    view.setUint16(6, 0, true);
    view.setUint16(8, entries.length, true);
    view.setUint16(10, entries.length, true);
    view.setUint32(12, centralSize, true);
    view.setUint32(16, offset, true);
    view.setUint16(20, 0, true);

    return new Blob([...parts, ...central, end], { type: "application/zip" });
  }

  return {
    add,
    blob,
    get count() {
      return entries.length;
    },
  };
}

/** 包里放文本（清单、说明）时统一用它，省得每个调用点各写一遍 TextEncoder */
export function encodeText(text) {
  return encoder.encode(String(text ?? ""));
}
