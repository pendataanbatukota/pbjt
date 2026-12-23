// =========================================================================
// KONFIGURASI: Ganti URL di bawah ini dengan URL Web App Google Apps Script
// =========================================================================
const GAS_WEBAPP_URL = "https://script.google.com/macros/s/AKfycbwi0tWHc10hBaWKcXQFIQrzHEUbsZ3NeY1JdHWwtzPHKbVsowPIYLIsBYiceAxtnNAD2g/exec";

const photoState = { bill: null, lokasi: null };
const sigPads = {};

// ==================== UTILITAS ====================
const fmtRupiah = (n) => "Rp " + Math.round(Number(n) || 0).toLocaleString("id-ID");

const fmtTanggalID = (isoDate) => {
  if (!isoDate) return "-";
  const d = new Date(isoDate + "T00:00:00");
  return d.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
};

const showToast = (msg, duration = 3500) => {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add("hidden"), duration);
};

const todayISO = () => new Date().toISOString().split("T")[0];

// ==================== NAVIGASI ====================
const viewMeta = {
  home: { title: "Monitoring PBJT", sub: "Formulir Pemantauan Lapangan" },
  perhotelan: { title: "PBJT Jasa Perhotelan", sub: "Isi data kamar & okupansi" },
  mamin: { title: "PBJT Makanan-Minuman", sub: "Isi pengunjung & dokumentasi foto" },
  hiburan: { title: "PBJT Hiburan / Wisata", sub: "Isi tiket & potensi omzet" },
};

const btnHome = document.getElementById("btn-home");

function showView(name) {
  Object.keys(viewMeta).forEach((v) => {
    document.getElementById("view-" + v).classList.toggle("hidden", v !== name);
  });
  btnHome.classList.toggle("hidden", name === "home");
  document.getElementById("header-title").textContent = viewMeta[name].title;
  document.getElementById("header-sub").textContent = viewMeta[name].sub;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

document.querySelectorAll(".form-card").forEach((card) => {
  card.addEventListener("click", () => showView(card.dataset.form));
});
btnHome.addEventListener("click", () => showView("home"));

// ==================== SIGNATURE PAD ====================
function initSigPad(key, canvasId) {
  const canvas = document.getElementById(canvasId);
  const ctx = canvas.getContext("2d");
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.strokeStyle = "#0f172a";

  let drawing = false;
  let hasInk = false;

  const getPos = (e) => {
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const start = (e) => {
    e.preventDefault();
    drawing = true;
    const p = getPos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  };

  const move = (e) => {
    if (!drawing) return;
    e.preventDefault();
    hasInk = true;
    const p = getPos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  };

  const end = () => { drawing = false; };

  canvas.addEventListener("mousedown", start);
  canvas.addEventListener("mousemove", move);
  window.addEventListener("mouseup", end);
  canvas.addEventListener("touchstart", start, { passive: false });
  canvas.addEventListener("touchmove", move, { passive: false });
  canvas.addEventListener("touchend", end);

  sigPads[key] = {
    clear() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      hasInk = false;
    },
    isEmpty() { return !hasInk; },
    toDataURL() { return hasInk ? canvas.toDataURL("image/png") : ""; },
  };
}

document.querySelectorAll(".sig-clear").forEach((btn) => {
  btn.addEventListener("click", () => sigPads[btn.dataset.sig].clear());
});

// ==================== KOMPRESI FOTO ====================
function compressImage(file, maxWidth = 1000, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        resolve(c.toDataURL("image/jpeg", quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function resetPhotoBox(previewId, labelText) {
  document.getElementById(previewId).innerHTML = `
    <span class="upload-icon">📷</span>
    <span>${labelText}</span>
  `;
}

function bindPhotoInput(inputId, previewId, key, defaultLabel) {
  document.getElementById(inputId).addEventListener("change", async (e) => {
    const file = e.target.files[0];
    const preview = document.getElementById(previewId);
    if (!file) {
      photoState[key] = null;
      resetPhotoBox(previewId, defaultLabel);
      return;
    }
    preview.innerHTML = "<span>Memproses foto...</span>";
    try {
      const dataUrl = await compressImage(file);
      photoState[key] = dataUrl;
      preview.innerHTML = `<img src="${dataUrl}" alt="Preview" /><span style="font-size:0.78rem">Ketuk untuk ganti foto</span>`;
    } catch {
      showToast("Gagal membaca gambar.");
      resetPhotoBox(previewId, defaultLabel);
    }
  });
}

// ==================== FORM 1: PERHOTELAN ====================
const hotelList = document.getElementById("hotel-list");

function renumberCards(container, prefix) {
  container.querySelectorAll(".repeat-item").forEach((el, idx) => {
    el.querySelector(".item-num").textContent = `${prefix} #${idx + 1}`;
  });
}

function addHotelRow() {
  const div = document.createElement("div");
  div.className = "repeat-item";
  div.innerHTML = `
    <div class="repeat-item-head">
      <span class="item-num">Tipe Kamar</span>
      <button type="button" class="btn-link btn-del-row">Hapus</button>
    </div>
    <div class="field">
      <label>Tipe Kamar *</label>
      <input type="text" class="h-tipe" placeholder="Contoh: Standard / Deluxe" required />
    </div>
    <div class="repeat-grid">
      <div class="field">
        <label>Harga Kamar (Rp) *</label>
        <input type="number" inputmode="numeric" class="h-harga" min="0" placeholder="0" required />
      </div>
      <div class="field">
        <label>Kamar Terjual *</label>
        <input type="number" inputmode="numeric" class="h-terjual" min="0" placeholder="0" required />
      </div>
    </div>
    <div class="repeat-subtotal">
      <span>Perkiraan Omzet</span>
      <strong class="h-omzet">Rp 0</strong>
    </div>
  `;
  div.querySelectorAll(".h-harga, .h-terjual").forEach((inp) =>
    inp.addEventListener("input", recalcHotel)
  );
  div.querySelector(".btn-del-row").addEventListener("click", () => {
    if (hotelList.children.length > 1) {
      div.remove();
      renumberCards(hotelList, "Tipe Kamar");
      recalcHotel();
    }
  });
  hotelList.appendChild(div);
  renumberCards(hotelList, "Tipe Kamar");
}

function recalcHotel() {
  let totalOmzet = 0;
  let totalTerjual = 0;
  hotelList.querySelectorAll(".repeat-item").forEach((item) => {
    const harga = Number(item.querySelector(".h-harga").value) || 0;
    const terjual = Number(item.querySelector(".h-terjual").value) || 0;
    const omzet = harga * terjual;
    item.querySelector(".h-omzet").textContent = fmtRupiah(omzet);
    totalOmzet += omzet;
    totalTerjual += terjual;
  });

  const totalKamar = Number(document.getElementById("h-total-kamar").value) || 0;
  const okupansi = totalKamar > 0 ? ((totalTerjual / totalKamar) * 100).toFixed(1) : 0;
  document.getElementById("h-okupansi").textContent = `${okupansi}%`;
  document.getElementById("h-total-omzet").textContent = fmtRupiah(totalOmzet);
}

document.getElementById("btn-add-hotel-row").addEventListener("click", addHotelRow);
document.getElementById("h-total-kamar").addEventListener("input", recalcHotel);

function collectPerhotelan() {
  const rows = [];
  let totalTerjual = 0;
  let totalOmzet = 0;
  hotelList.querySelectorAll(".repeat-item").forEach((item) => {
    const tipe = item.querySelector(".h-tipe").value.trim();
    const harga = Number(item.querySelector(".h-harga").value) || 0;
    const terjual = Number(item.querySelector(".h-terjual").value) || 0;
    const omzet = harga * terjual;
    totalTerjual += terjual;
    totalOmzet += omzet;
    rows.push({ tipe, harga, terjual, omzet });
  });
  const totalKamar = Number(document.getElementById("h-total-kamar").value) || 0;
  const okupansi = totalKamar > 0 ? Number(((totalTerjual / totalKamar) * 100).toFixed(1)) : 0;

  return {
    jenis_form: "perhotelan",
    nama_wp: document.getElementById("h-wp").value.trim(),
    tanggal: document.getElementById("h-tanggal").value,
    rows,
    total_kamar: totalKamar,
    total_terjual: totalTerjual,
    okupansi,
    total_omzet: totalOmzet,
    catatan: document.getElementById("h-catatan").value.trim(),
    petugas: document.getElementById("h-petugas").value.trim(),
    ttd_base64: sigPads.perhotelan.toDataURL(),
  };
}

// ==================== FORM 2: MAKANAN-MINUMAN ====================
function collectMamin() {
  return {
    jenis_form: "mamin",
    nama_wp: document.getElementById("m-wp").value.trim(),
    tanggal: document.getElementById("m-tanggal").value,
    jam_pemantauan: document.getElementById("m-jam").value.trim(),
    jumlah_pengunjung: Number(document.getElementById("m-pengunjung").value) || 0,
    foto_bill_base64: photoState.bill || "",
    foto_lokasi_base64: photoState.lokasi || "",
    petugas: document.getElementById("m-petugas").value.trim(),
    ttd_base64: sigPads.mamin.toDataURL(),
  };
}

// ==================== FORM 3: HIBURAN / WISATA ====================
const wisataList = document.getElementById("wisata-list");

function addWisataRow() {
  const div = document.createElement("div");
  div.className = "repeat-item";
  div.innerHTML = `
    <div class="repeat-item-head">
      <span class="item-num">Tiket</span>
      <button type="button" class="btn-link btn-del-row">Hapus</button>
    </div>
    <div class="repeat-grid">
      <div class="field">
        <label>Harga Tiket (Rp) *</label>
        <input type="number" inputmode="numeric" class="w-harga" min="0" placeholder="0" required />
      </div>
      <div class="field">
        <label>Jml Pengunjung *</label>
        <input type="number" inputmode="numeric" class="w-pengunjung" min="0" placeholder="0" required />
      </div>
    </div>
    <div class="field" style="margin-top:10px">
      <label>Keterangan</label>
      <input type="text" class="w-ket" placeholder="Contoh: Tiket Dewasa / Anak / Wahana" />
    </div>
  `;
  div.querySelectorAll(".w-harga, .w-pengunjung").forEach((inp) =>
    inp.addEventListener("input", recalcWisata)
  );
  div.querySelector(".btn-del-row").addEventListener("click", () => {
    if (wisataList.children.length > 1) {
      div.remove();
      renumberCards(wisataList, "Tiket");
      recalcWisata();
    }
  });
  wisataList.appendChild(div);
  renumberCards(wisataList, "Tiket");
}

function recalcWisata() {
  let total = 0;
  wisataList.querySelectorAll(".repeat-item").forEach((item) => {
    const harga = Number(item.querySelector(".w-harga").value) || 0;
    const jml = Number(item.querySelector(".w-pengunjung").value) || 0;
    total += harga * jml;
  });
  document.getElementById("w-potensi-omzet").textContent = fmtRupiah(total);
}

document.getElementById("btn-add-wisata-row").addEventListener("click", addWisataRow);

function collectHiburan() {
  const rows = [];
  let potensiOmzet = 0;
  wisataList.querySelectorAll(".repeat-item").forEach((item) => {
    const harga = Number(item.querySelector(".w-harga").value) || 0;
    const pengunjung = Number(item.querySelector(".w-pengunjung").value) || 0;
    const keterangan = item.querySelector(".w-ket").value.trim();
    potensiOmzet += harga * pengunjung;
    rows.push({ harga, pengunjung, keterangan });
  });

  return {
    jenis_form: "hiburan",
    nama_wp: document.getElementById("w-wp").value.trim(),
    tanggal: document.getElementById("w-tanggal").value,
    waktu_operasional: document.getElementById("w-waktu").value.trim(),
    rows,
    potensi_omzet: potensiOmzet,
    petugas: document.getElementById("w-petugas").value.trim(),
    ttd_base64: sigPads.hiburan.toDataURL(),
  };
}

// ==================== KIRIM KE GOOGLE APPS SCRIPT ====================
async function submitToGAS(payload, submitBtn) {
  if (!GAS_WEBAPP_URL || GAS_WEBAPP_URL.includes("PASTE_URL")) {
    showToast("URL Google Apps Script belum diisi di app.js!", 5000);
    return;
  }

  const origText = submitBtn.textContent;
  submitBtn.disabled = true;
  submitBtn.textContent = "Mengirim...";

  try {
    const res = await fetch(GAS_WEBAPP_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (json.status === "ok") {
      showToast("Berhasil tersimpan ke Google Spreadsheet!");
    } else {
      showToast("Gagal menyimpan: " + (json.message || "Error tidak diketahui"), 5000);
    }
  } catch {
    showToast("Gagal terhubung ke server. Periksa koneksi atau URL Apps Script.", 5000);
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = origText;
  }
}

document.getElementById("form-perhotelan").addEventListener("submit", (e) => {
  e.preventDefault();
  if (sigPads.perhotelan.isEmpty()) return showToast("Mohon isi tanda tangan petugas.");
  submitToGAS(collectPerhotelan(), e.submitter);
});

document.getElementById("form-mamin").addEventListener("submit", (e) => {
  e.preventDefault();
  if (!photoState.bill || !photoState.lokasi)
    return showToast("Mohon unggah Foto Bill/Struk dan Foto Situasi/Lokasi.");
  if (sigPads.mamin.isEmpty()) return showToast("Mohon isi tanda tangan petugas.");
  submitToGAS(collectMamin(), e.submitter);
});

document.getElementById("form-hiburan").addEventListener("submit", (e) => {
  e.preventDefault();
  if (sigPads.hiburan.isEmpty()) return showToast("Mohon isi tanda tangan petugas.");
  submitToGAS(collectHiburan(), e.submitter);
});

// ==================== CETAK / SIMPAN PDF ====================
function esc(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function renderPrint(type) {
  const area = document.getElementById("print-area");

  if (type === "perhotelan") {
    const d = collectPerhotelan();
    const rowsHtml = d.rows
      .map(
        (r) => `
      <tr>
        <td>${esc(r.tipe)} — ${fmtRupiah(r.harga)}</td>
        <td style="text-align:center">${r.terjual}</td>
        <td style="text-align:right">${fmtRupiah(r.omzet)}</td>
      </tr>`
      )
      .join("");

    area.innerHTML = `
      <div class="p-title">FORM MONITORING PBJT JASA PERHOTELAN</div>
      <table class="p-meta">
        <tr><td class="lbl">Nama Wajib Pajak</td><td class="sep">:</td><td>${esc(d.nama_wp)}</td></tr>
        <tr><td class="lbl">Hari / Tanggal</td><td class="sep">:</td><td>${fmtTanggalID(d.tanggal)}</td></tr>
      </table>
      <table class="p-table">
        <thead>
          <tr>
            <th>TIPE DAN HARGA KAMAR</th>
            <th>JUMLAH KAMAR TERJUAL</th>
            <th>PERKIRAAN OMZET</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr>
            <td><strong>Total</strong></td>
            <td style="text-align:center"><strong>${d.total_terjual}</strong></td>
            <td style="text-align:right"><strong>${fmtRupiah(d.total_omzet)}</strong></td>
          </tr>
        </tbody>
      </table>
      <p>Jumlah total kamar yang ada di hotel = <strong>${d.total_kamar}</strong> kamar</p>
      <p>Okupansi = <strong>${d.okupansi}%</strong></p>
      <p>Catatan : ${esc(d.catatan || "-")}</p>
      <div class="p-sign-wrap">
        <div class="p-sign-box">
          <div>Petugas</div>
          <div class="p-sign-img">${d.ttd_base64 ? `<img src="${d.ttd_base64}" />` : ""}</div>
          <div>( ${esc(d.petugas || ".........................")} )</div>
        </div>
      </div>`;
  } else if (type === "mamin") {
    const d = collectMamin();
    area.innerHTML = `
      <div class="p-title">FORM MONITORING PBJT MAKANAN-MINUMAN</div>
      <table class="p-meta">
        <tr><td class="lbl">Nama Wajib Pajak</td><td class="sep">:</td><td>${esc(d.nama_wp)}</td></tr>
        <tr><td class="lbl">Hari / Tanggal</td><td class="sep">:</td><td>${fmtTanggalID(d.tanggal)}</td></tr>
        <tr><td class="lbl">Jam Pemantauan</td><td class="sep">:</td><td>${esc(d.jam_pemantauan)}</td></tr>
      </table>
      <p>Perkiraan jumlah pengunjung pada Jam Pemantauan = <strong>${d.jumlah_pengunjung}</strong> pengunjung</p>
      <table class="p-table">
        <thead>
          <tr>
            <th style="width:50%">FOTO BILL / STRUK</th>
            <th style="width:50%">FOTO SITUASI / LOKASI</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td class="p-photo-cell">${d.foto_bill_base64 ? `<img src="${d.foto_bill_base64}" />` : "-"}</td>
            <td class="p-photo-cell">${d.foto_lokasi_base64 ? `<img src="${d.foto_lokasi_base64}" />` : "-"}</td>
          </tr>
        </tbody>
      </table>
      <div class="p-sign-wrap">
        <div class="p-sign-box">
          <div>Petugas</div>
          <div class="p-sign-img">${d.ttd_base64 ? `<img src="${d.ttd_base64}" />` : ""}</div>
          <div>( ${esc(d.petugas || ".........................")} )</div>
        </div>
      </div>`;
  } else if (type === "hiburan") {
    const d = collectHiburan();
    const rowsHtml = d.rows
      .map(
        (r) => `
      <tr>
        <td style="text-align:right">${fmtRupiah(r.harga)}</td>
        <td style="text-align:center">${r.pengunjung}</td>
        <td>${esc(r.keterangan)}</td>
      </tr>`
      )
      .join("");

    area.innerHTML = `
      <div class="p-title">FORM MONITORING TEMPAT WISATA</div>
      <table class="p-meta">
        <tr><td class="lbl">Nama Wajib Pajak</td><td class="sep">:</td><td>${esc(d.nama_wp)}</td></tr>
        <tr><td class="lbl">Hari / Tanggal</td><td class="sep">:</td><td>${fmtTanggalID(d.tanggal)}</td></tr>
        <tr><td class="lbl">Waktu Operasional</td><td class="sep">:</td><td>${esc(d.waktu_operasional)}</td></tr>
      </table>
      <table class="p-table">
        <thead>
          <tr>
            <th>HARGA TIKET</th>
            <th>JUMLAH PENGUNJUNG</th>
            <th>KETERANGAN</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <p>Perkiraan potensi omzet = <strong>${fmtRupiah(d.potensi_omzet)}</strong></p>
      <div class="p-sign-wrap">
        <div class="p-sign-box">
          <div>Petugas</div>
          <div class="p-sign-img">${d.ttd_base64 ? `<img src="${d.ttd_base64}" />` : ""}</div>
          <div>( ${esc(d.petugas || ".........................")} )</div>
        </div>
      </div>`;
  }

  window.print();
}

document.querySelectorAll("[data-print]").forEach((btn) => {
  btn.addEventListener("click", () => renderPrint(btn.dataset.print));
});

// ==================== RESET FORM ====================
document.querySelectorAll("[data-reset]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const type = btn.dataset.reset;
    document.getElementById("form-" + type).reset();
    sigPads[type].clear();
    if (type === "perhotelan") {
      hotelList.innerHTML = "";
      addHotelRow();
      document.getElementById("h-tanggal").value = todayISO();
      recalcHotel();
    } else if (type === "mamin") {
      photoState.bill = null;
      photoState.lokasi = null;
      resetPhotoBox("preview-bill", "Ketuk untuk ambil / pilih foto Bill");
      resetPhotoBox("preview-lokasi", "Ketuk untuk ambil / pilih foto Lokasi");
      document.getElementById("m-tanggal").value = todayISO();
    } else if (type === "hiburan") {
      wisataList.innerHTML = "";
      addWisataRow();
      document.getElementById("w-tanggal").value = todayISO();
      recalcWisata();
    }
    showToast("Formulir direset.");
  });
});

// ==================== INISIALISASI ====================
initSigPad("perhotelan", "sig-perhotelan");
initSigPad("mamin", "sig-mamin");
initSigPad("hiburan", "sig-hiburan");

bindPhotoInput("m-foto-bill", "preview-bill", "bill", "Ketuk untuk ambil / pilih foto Bill");
bindPhotoInput("m-foto-lokasi", "preview-lokasi", "lokasi", "Ketuk untuk ambil / pilih foto Lokasi");

addHotelRow();
addWisataRow();

document.getElementById("h-tanggal").value = todayISO();
document.getElementById("m-tanggal").value = todayISO();
document.getElementById("w-tanggal").value = todayISO();