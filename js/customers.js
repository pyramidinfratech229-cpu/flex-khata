/* Flex Khata — parties: customers (Sundry Debtors) and suppliers (Sundry Creditors) */

/* ---------- parties ---------- */
// group: 'debtor' for a party who takes goods from us on credit, 'creditor' for one we buy from on credit
function openCustomer(id, prefill, after, group) {
  const c = id ? S.customers[id] : { company: prefill || '', credit: settings().credit, group: group || 'debtor' };
  const g = partyGroup(c);
  modal(`<h3>${id ? 'Edit Party' : g === 'creditor' ? 'New Supplier' : 'New Customer'}</h3>
    <div class="grid">
      <label class="wide"><span class="req">Company / Party name</span><input id="f-company" value="${esc(c.company)}"></label>
      <label class="wide"><span>Group</span><select id="f-group"><option value="debtor" ${g === 'debtor' ? 'selected' : ''}>Sundry Debtors — customer, takes goods on credit (owes you)</option><option value="creditor" ${g === 'creditor' ? 'selected' : ''}>Sundry Creditors — supplier, you buy on credit (you owe)</option></select></label>
      <label><span>Contact person</span><input id="f-name" value="${esc(c.name || '')}"></label>
      <label><span>Phone</span><input id="f-phone" value="${esc(c.phone || '')}"></label>
      <label><span>GSTIN</span><input id="f-gst" value="${esc(c.gst || '')}"></label>
      <label><span>City</span><input id="f-city" value="${esc(c.city || '')}"></label>
      <label class="wide"><span>Address</span><textarea id="f-addr">${esc(c.addr || '')}</textarea></label>
      <label><span>Credit days</span><input type="number" id="f-credit" value="${c.credit ?? ''}" min="0"></label>
      <label><span>Opening balance (₹)</span><input type="number" id="f-opening" value="${c.opening || 0}"></label>
      <label><span>Opening date</span><input type="date" id="f-opdate" value="${c.openingDate || today()}"></label>
      <p class="help wide">Opening balance: for a customer, what they owed you before the app; for a supplier, what you owed them. A minus figure is an advance.</p>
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
      group: $('f-group').value === 'creditor' ? 'creditor' : 'debtor',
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
      toast('Party saved');
      renderAll();
      after && after(cid);
    }
  };
  setTimeout(() => $('f-company')?.focus(), 50); // the form may already be closed
}
