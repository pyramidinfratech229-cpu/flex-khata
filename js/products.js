/* Flex Khata — products: HSN, roll size, rate, bulk import */

/* ---------- products ---------- */
function openProduct(id) {
  const p = id ? S.products[id] : { unit: 'roll', sqft: 2411 };
  const types = [
    ...new Set(
      Object.values(S.products)
        .map((x) => x.type)
        .filter(Boolean),
    ),
  ];
  modal(`<h3>${id ? 'Edit Product' : 'New Product'}</h3>
    <div class="grid">
      <label class="wide"><span class="req">Product name</span><input id="f-pname" value="${esc(p.name || '')}" placeholder="e.g. Star Flex 10 ft Roll 340 GSM"></label>
      <label><span>Product type</span><input id="f-ptype" list="typeList" value="${esc(p.type || '')}" placeholder="Flex / Star Flex / Backlit / Vinyl…"><datalist id="typeList">${types.map((t) => `<option value="${esc(t)}">`).join('')}</datalist></label>
      <label><span class="req">HSN code</span><input id="f-hsn" class="num" value="${esc(p.hsn || '')}" placeholder="e.g. 3921"></label>
      <label class="wide"><span>Description (printed under the item on challan / invoice)</span><textarea id="f-desc" placeholder="e.g. 3.20 m x 70 m, 280 GSM, matte finish, 1021 quality">${esc(p.desc || '')}</textarea></label>
      <label><span>Sold by</span><select id="f-unit" onchange="document.getElementById('f-sqft-wrap').hidden=this.value!=='roll';document.getElementById('f-rate-lbl').textContent=this.value==='pcs'?'Rate per piece (₹)':'Rate per sq.ft (₹)'"><option value="roll" ${p.unit === 'roll' ? 'selected' : ''}>Roll (standard sq.ft × rate/sq.ft)</option><option value="sqft" ${p.unit === 'sqft' ? 'selected' : ''}>Sq.ft (cut piece)</option><option value="pcs" ${p.unit === 'pcs' ? 'selected' : ''}>Piece (standee, frame, accessory — no sq.ft)</option></select></label>
      <label><span id="f-rate-lbl">${p.unit === 'pcs' ? 'Rate per piece (₹)' : 'Rate per sq.ft (₹)'}</span><input type="number" id="f-rate" value="${p.rate ?? ''}" min="0" step="0.01"></label>
      <div class="wide grid" id="f-sqft-wrap" ${p.unit !== 'roll' ? 'hidden' : ''} style="background:var(--bg);border-radius:8px;padding:10px">
        <label><span>Roll width (m)</span><input type="number" id="f-wm" class="num" value="${p.widthM || ''}" step="any" placeholder="3.20" oninput="calcRollSqft()"></label>
        <label><span>Roll length (m)</span><input type="number" id="f-lm" class="num" value="${p.lengthM || ''}" step="any" placeholder="70" oninput="calcRollSqft()"></label>
        <label><span class="req">Standard sq.ft per roll</span><input type="number" id="f-sqft" class="num" value="${p.sqft || ''}" min="0" step="any" placeholder="10 ft roll = 2411"></label>
        <p class="help wide">Type width × length in meters and sq.ft fills in (1 m² = 10.764 sq.ft): 3.20 × 70 m = 2411 sq.ft. Or type the sq.ft directly.</p>
      </div>
    </div>
    <p class="help">Roll price = standard sq.ft × rate. In a challan you type the number of rolls; sq.ft and amount multiply automatically. Sq.ft is not compulsory: a standee or any item sold by the piece is simply qty × rate.</p>
    <div class="form-foot"><span class="status" id="f-status"></span><div class="row end">${id ? `<button class="danger" onclick="askDelete('product','${id}')">Delete</button>` : ''}<button onclick="closeModal()">Cancel</button><button class="pri" id="f-save">Save</button></div></div>`);
  $('f-save').onclick = async () => {
    const name = $('f-pname').value.trim();
    if (!name) {
      $('f-status').textContent = 'Name is required';
      $('f-status').className = 'status err';
      return;
    }
    const unit = $('f-unit').value;
    const sqft = unit === 'roll' ? Number($('f-sqft').value || 0) : unit === 'sqft' ? 1 : 0;
    if (unit === 'roll' && sqft <= 0) {
      $('f-status').textContent = 'Enter the standard sq.ft per roll';
      $('f-status').className = 'status err';
      return;
    }
    const pid = id || uid('p');
    const doc = {
      id: pid,
      name,
      type: $('f-ptype').value.trim(),
      hsn: $('f-hsn').value.trim(),
      desc: $('f-desc').value.trim(),
      unit,
      sqft,
      rate: Number($('f-rate').value || 0),
      widthM: Number($('f-wm').value || 0),
      lengthM: Number($('f-lm').value || 0),
    };
    if (await write('products', pid, doc, 'f-status')) {
      S.products[pid] = doc;
      closeModal();
      toast('Product saved');
      renderAll();
    }
  };
  setTimeout(() => $('f-pname')?.focus(), 50);
}
function calcRollSqft() {
  const w = Number($('f-wm').value || 0),
    l = Number($('f-lm').value || 0);
  if (w > 0 && l > 0) $('f-sqft').value = Math.round(w * l * 10.7639);
}
function openBulkProducts() {
  modal(`<h3>Products bulk import</h3><p class="help">One product per line: <code>Name, Type, HSN, Sold by (roll/sqft/pcs), Sq.ft per roll, Rate, Description</code> — comma or tab separated. Copy 6 columns from Excel / Google Sheets and paste here. A heading row is skipped.</p>
    <textarea id="f-bulk" style="min-height:220px;font-family:var(--font-num);font-size:13px" placeholder="Normal Flex 10ft Roll 280 GSM, Flex, 3921, roll, 2411, 5.5&#10;Star Flex 10ft Roll, Star Flex, 3921, roll, 2411, 7&#10;Flex cut piece, Flex, 3921, sqft, , 7.5&#10;Eyelets (pkt 100), Accessory, 8308, pcs, , 150"></textarea>
    <div class="form-foot"><span class="status" id="f-status"></span><div class="row end"><button onclick="closeModal()">Cancel</button><button class="pri" id="f-save">Import</button></div></div>`);
  $('f-save').onclick = async () => {
    const lines = $('f-bulk')
      .value.split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    let n = 0,
      skip = 0;
    const existing = {};
    for (const p of Object.values(S.products)) existing[p.name.toLowerCase()] = p.id;
    $('f-save').disabled = true;
    for (let i = 0; i < lines.length; i++) {
      const f = lines[i].split(/\t|,/).map((x) => x.trim());
      if (i === 0 && /name|product/i.test(f[0]) && isNaN(Number(f[5]))) continue;
      if (!f[0]) continue;
      let unit = (f[3] || 'roll').toLowerCase();
      unit = unit.startsWith('p') ? 'pcs' : unit.startsWith('s') ? 'sqft' : 'roll';
      const pid = existing[f[0].toLowerCase()] || uid('p');
      const doc = {
        id: pid,
        name: f[0],
        type: f[1] || '',
        hsn: f[2] || '',
        unit,
        sqft: unit === 'roll' ? Number(f[4] || 0) : unit === 'sqft' ? 1 : 0,
        rate: Number(f[5] || 0),
        desc: f[6] || '',
        widthM: 0,
        lengthM: 0,
      };
      if (await write('products', pid, doc, 'f-status', { silent: true })) {
        S.products[pid] = doc;
        n++;
      } else {
        skip++;
      }
      $('f-status').textContent = `${n} imported…`;
    }
    $('f-save').disabled = false;
    closeModal();
    if (n) logEvent('add', 'products', n + ' products imported in bulk');
    toast(`${n} products imported${skip ? ', ' + skip + ' failed' : ''}`);
    renderAll();
  };
}
