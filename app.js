// =========================================================================
// KONFIGURASI: Ganti URL di bawah ini dengan URL Web App Google Apps Script
// =========================================================================
const GAS_WEBAPP_URL = "https://script.google.com/macros/s/AKfycbwi0tWHc10hBaWKcXQFIQrzHEUbsZ3NeY1JdHWwtzPHKbVsowPIYLIsBYiceAxtnNAD2g/exec";

const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB per foto
const photoState = { bill: [], lokasi: [] };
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

// ==================== KOMPRESI FOTO, GEOTAG & WAKTU WIB ====================
function formatWIB(date = new Date()) {
  const parts = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const get = (type) => parts.find((p) => p.type === type)?.value || "00";
  return `${get("day")}/${get("month")}/${get("year")} ${get("hour")}:${get("minute")}:${get("second")} WIB`;
}

function getCurrentLocation(timeoutMs = 10000) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve({ ok: false, reason: "Geolocation tidak didukung browser" });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          ok: true,
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy),
        });
      },
      (err) => {
        let reason = "Lokasi tidak tersedia";
        if (err.code === 1) reason = "Izin lokasi ditolak";
        else if (err.code === 3) reason = "Waktu pencarian lokasi habis";
        resolve({ ok: false, reason });
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 }
    );
  });
}

function compressImage(file, maxWidth = 1000, quality = 0.72, watermark = null) {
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
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);

        if (watermark) {
          const fontSize = Math.max(12, Math.round(w * 0.023));
          const padX = Math.round(fontSize * 0.8);
          const padY = Math.round(fontSize * 0.6);
          const lineHeight = Math.round(fontSize * 1.35);
          const barHeight = padY * 2 + lineHeight * 2;

          ctx.fillStyle = "rgba(15, 23, 42, 0.68)";
          ctx.fillRect(0, h - barHeight, w, barHeight);

          ctx.fillStyle = "#ffffff";
          ctx.font = `600 ${fontSize}px sans-serif`;
          ctx.textBaseline = "top";
          ctx.fillText(`Waktu: ${watermark.wibTime}`, padX, h - barHeight + padY);
          ctx.fillText(`Lokasi: ${watermark.locationText}`, padX, h - barHeight + padY + lineHeight);
        }

        resolve(c.toDataURL("image/jpeg", quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function renderPhotoList(key) {
  const listEl = document.getElementById(`preview-list-${key}`);
  const countEl = document.getElementById(`count-${key}`);
  const items = photoState[key];
  const emptyText = key === "bill" ? "Belum ada foto Bill / Struk" : "Belum ada foto Situasi / Lokasi";

  countEl.textContent = `${items.length} foto`;

  if (items.length === 0) {
    listEl.innerHTML = `<div class="photo-empty">${emptyText}</div>`;
    return;
  }

  listEl.innerHTML = items
    .map((item, idx) => {
      const badge =
        item.source === "camera"
          ? `<span class="photo-badge camera">Kamera • WIB</span>`
          : `<span class="photo-badge gallery">Galeri</span>`;
      const metaLines =
        item.source === "camera"
          ? `<span>${esc(item.wib_time)}</span><span>${
              item.lat !== null ? `${item.lat}, ${item.lng}` : esc(item.location_note || "Lokasi tidak tersedia")
            }</span>`
          : `<span>${(item.size / (1024 * 1024)).toFixed(2)} MB</span>`;

      return `
        <div class="photo-thumb-card">
          <button type="button" class="photo-remove-btn" data-remove-photo="${key}" data-idx="${idx}" title="Hapus foto">×</button>
          <img src="${item.base64}" alt="Foto ${idx + 1}" />
          <div class="photo-thumb-meta">
            ${badge}
            ${metaLines}
          </div>
        </div>
      `;
    })
    .join("");

  listEl.querySelectorAll("[data-remove-photo]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const k = btn.dataset.removePhoto;
      const i = Number(btn.dataset.idx);
      photoState[k].splice(i, 1);
      renderPhotoList(k);
    });
  });
}

function bindPhotoInputs(key) {
  const camInput = document.getElementById(`m-foto-${key}-camera`);
  const galInput = document.getElementById(`m-foto-${key}-gallery`);

  const handleFiles = async (files, source) => {
    if (!files || files.length === 0) return;

    let locationInfo = null;
    let wibTime = null;

    if (source === "camera") {
      wibTime = formatWIB(new Date());
      showToast("Mengambil lokasi GPS & memproses foto...", 3000);
      locationInfo = await getCurrentLocation();
      if (!locationInfo.ok) {
        showToast(`Info GPS: ${locationInfo.reason}. Foto tetap disimpan dengan waktu WIB.`, 4000);
      }
    }

    for (const file of Array.from(files)) {
      if (file.size > MAX_PHOTO_BYTES) {
        showToast(`Foto "${file.name}" melebihi batas maksimal 10 MB.`, 4500);
        continue;
      }

      try {
        const locationText =
          source === "camera"
            ? locationInfo.ok
              ? `${locationInfo.lat}, ${locationInfo.lng} (±${locationInfo.accuracy}m)`
              : locationInfo.reason
            : "";

        const watermark = source === "camera" ? { wibTime, locationText } : null;
        const dataUrl = await compressImage(file, 1000, 0.72, watermark);

        photoState[key].push({
          base64: dataUrl,
          source,
          name: file.name,
          size: file.size,
          wib_time: wibTime,
          lat: locationInfo?.ok ? locationInfo.lat : null,
          lng: locationInfo?.ok ? locationInfo.lng : null,
          accuracy: locationInfo?.ok ? locationInfo.accuracy : null,
          location_note: locationInfo && !locationInfo.ok ? locationInfo.reason : "",
        });
      } catch {
        showToast(`Gagal memproses gambar "${file.name}".`);
      }
    }

    renderPhotoList(key);
  };

  camInput.addEventListener("change", async (e) => {
    await handleFiles(e.target.files, "camera");
    camInput.value = "";
  });

  galInput.addEventListener("change", async (e) => {
    await handleFiles(e.target.files, "gallery");
    galInput.value = "";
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
    foto_bill_list: photoState.bill,
    foto_lokasi_list: photoState.lokasi,
    // Kompatibilitas mundur untuk foto pertama
    foto_bill_base64: photoState.bill[0]?.base64 || "",
    foto_lokasi_base64: photoState.lokasi[0]?.base64 || "",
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
  if (photoState.bill.length === 0 || photoState.lokasi.length === 0)
    return showToast("Mohon unggah minimal 1 Foto Bill/Struk dan 1 Foto Situasi/Lokasi.");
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

function renderPrintSign(petugas, ttdBase64, withSignature) {
  const sigImg = withSignature && ttdBase64 ? `<img src="${ttdBase64}" />` : "";
  return `
      <div class="p-sign-wrap">
        <div class="p-sign-box">
          <div>Petugas</div>
          <div class="p-sign-img">${sigImg}</div>
          <div>( ${esc(petugas || ".........................")} )</div>
        </div>
      </div>`;
}

function renderPrint(type, withSignature = true) {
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
      ${renderPrintSign(d.petugas, d.ttd_base64, withSignature)}`;
  } else if (type === "mamin") {
    const d = collectMamin();
    const renderPrintPhotos = (list) => {
      if (!list || list.length === 0) return "-";
      return `<div class="p-photo-grid">${list
        .map((p) => {
          const cap =
            p.source === "camera"
              ? `<div class="p-photo-caption">${esc(p.wib_time)} • ${
                  p.lat !== null ? `${p.lat}, ${p.lng}` : esc(p.location_note)
                }</div>`
              : "";
          return `<div class="p-photo-item"><img src="${p.base64}" />${cap}</div>`;
        })
        .join("")}</div>`;
    };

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
            <td class="p-photo-cell">${renderPrintPhotos(d.foto_bill_list)}</td>
            <td class="p-photo-cell">${renderPrintPhotos(d.foto_lokasi_list)}</td>
          </tr>
        </tbody>
      </table>
      ${renderPrintSign(d.petugas, d.ttd_base64, withSignature)}`;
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
      ${renderPrintSign(d.petugas, d.ttd_base64, withSignature)}`;
  }

  window.print();
}

const printModal = document.getElementById("print-modal");
let pendingPrintType = null;

function closePrintModal() {
  printModal.classList.add("hidden");
  pendingPrintType = null;
}

document.querySelectorAll("[data-print]").forEach((btn) => {
  btn.addEventListener("click", () => {
    pendingPrintType = btn.dataset.print;
    printModal.classList.remove("hidden");
  });
});

document.getElementById("btn-print-with-sig").addEventListener("click", () => {
  const type = pendingPrintType;
  closePrintModal();
  if (type) renderPrint(type, true);
});

document.getElementById("btn-print-no-sig").addEventListener("click", () => {
  const type = pendingPrintType;
  closePrintModal();
  if (type) renderPrint(type, false);
});

document.getElementById("btn-print-cancel").addEventListener("click", closePrintModal);
printModal.addEventListener("click", (e) => {
  if (e.target === printModal) closePrintModal();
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
      photoState.bill = [];
      photoState.lokasi = [];
      renderPhotoList("bill");
      renderPhotoList("lokasi");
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

bindPhotoInputs("bill");
bindPhotoInputs("lokasi");
renderPhotoList("bill");
renderPhotoList("lokasi");

addHotelRow();
addWisataRow();

document.getElementById("h-tanggal").value = todayISO();
document.getElementById("m-tanggal").value = todayISO();
document.getElementById("w-tanggal").value = todayISO();
