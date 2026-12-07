/* Flex Khata — customers (parties) */

/* ---------- customers ---------- */
function openCustomer(id, prefill, after) {
  const c = id ? S.customers[id] : { company: prefill || '', credit: settings().credit };
  modal(`<h3>${id ? 'Edit Customer' : 'New Customer'}</h3>
    <div class="grid">
      <label class="wide"><span class="req">Company / Party name</span><input id="f-company" value="${esc(c.company)}"></label>
      <label><span>Contact person</span><input id="f-name" value="${esc(c.name || '')}"></label>
      <label><span>Phone</span><input id="f-phone" value="${esc(c.phone || '')}"></label>
      <label><span>GSTIN</span><input id="f-gst" value="${esc(c.gst || '')}"></label>
      <label><span>City</span><input id="f-city" value="${esc(c.city || '')}"></label>
      <label class="wide"><span>Address</span><textarea id="f-addr">${esc(c.addr || '')}</textarea></label>
      <label><span>Credit days</span><input type="number" id="f-credit" value="${c.credit ?? ''}" min="0"></label>
      <label><span>Opening balance (₹)</span><input type="number" id="f-opening" value="${c.opening || 0}"></label>
      <label><span>Opening date</span><input type="date" id="f-opdate" value="${c.openingDate || today()}"></label>
      <label class="wide"><span>Note (special rate, terms…)</span><input id="f-note" value="${esc(c.note || '')}"></label>
    </div>
    <div class="form-foot"><span class="status" id="f-status"></span><div class="row end">${id ? `<button class="danger" onclick="askDelete('customer','${id}')">Delete</button>` : ''}<button onclick="closeModal()">Cancel</button><button class="pri" id="f-save">Save</button></div></div>`);
  $('f-save').onclick = async () => {
    const company = $('f-company').value.trim();
    if (!company) {
      $('f-status').textContent = 'Company name is required';
      $('f-status').className = 'status err';
      return;
    }
    const cid = id || uid('c');
    const doc = {
      id: cid,
      company,
      name: $('f-name').value.trim(),
      phone: $('f-phone').value.trim(),
      gst: $('f-gst').value.trim().toUpperCase(),
      city: $('f-city').value.trim(),
      addr: $('f-addr').value.trim(),
      credit: $('f-credit').value === '' ? null : Number($('f-credit').value),
      opening: Number($('f-opening').value || 0),
      openingDate: $('f-opdate').value || today(),
      note: $('f-note').value.trim(),
      created: c.created || today(),
    };
    if (await write('customers', cid, doc, 'f-status')) {
      S.customers[cid] = doc;
      closeModal();
      toast('Customer saved');
      renderAll();
      after && after(cid);
    }
  };
  setTimeout(() => $('f-company')?.focus(), 50); // the form may already be closed
}
