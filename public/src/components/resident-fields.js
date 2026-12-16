// The resident details asked for in the console ("Add resident") and on an onboarding link (/join):
// the person, their other phone number, emergency contacts and vehicles. Forms are built from blocks
// that can be shown or hidden (new household / joining one); only the visible blocks are read.
import { html, $$ } from '../core/dom.js';
import { renderFields, readForm } from './form.js';
import { phoneRule } from '../core/format.js';
import { RELATIONSHIPS } from '../config/estate.js';

export const OWNERSHIP = [['owner', 'Owner'], ['tenant', 'Tenant']];
export const MEMBER_RELS = RELATIONSHIPS.filter(([k]) => k !== 'head');

export const personFields = ({ idRequired = false } = {}) => [
  { name: 'name', label: 'Full name (as on the ID)', required: true, span: 6, maxlength: 100, autocomplete: 'name' },
  { name: 'phone', label: 'Phone (for the serial number and signing in)', type: 'tel', required: true, span: 6, validate: phoneRule, autocomplete: 'tel' },
  { name: 'altPhone', label: 'Other phone number (optional)', type: 'tel', span: 6, validate: phoneRule },
  { name: 'idNo', label: `National ID / passport number${idRequired ? '' : ' (optional)'}`, required: idRequired, span: 6, maxlength: 20 },
  { name: 'email', label: 'Email (optional)', type: 'email', span: 12, autocomplete: 'email' },
];

export const emergencyField = ({ required = false } = {}) => ({
  name: 'emergency', label: required ? 'Emergency contacts (at least one)' : 'Emergency contacts', type: 'lines', required, addLabel: 'Add another contact',
  fields: [{ name: 'name', label: 'Name', required: true, width: '1.3fr' }, { name: 'relation', label: 'Relationship (e.g. sister)' }, { name: 'phone', label: 'Phone', type: 'tel', required: true }],
});

export const vehiclesField = () => ({
  name: 'vehicles', label: 'Vehicles (helps the gate recognise the cars)', type: 'lines', startEmpty: true, addLabel: 'Add a car',
  fields: [{ name: 'plate', label: 'Number plate', required: true, placeholder: 'KDA 123A' }, { name: 'make', label: 'Make / model' }, { name: 'color', label: 'Colour' }],
});

/** A form block: <div data-block="key">fields</div>. */
export const block = (key, fields, values, hidden = false) => html`<div data-block="${key}" ${hidden ? 'hidden' : ''}>${renderFields(fields, values)}</div>`;

/** Reads every visible block; returns { values, valid }. */
export function readBlocks(root, blocks) {
  let valid = true; const values = {};
  for (const [key, fields] of Object.entries(blocks)) {
    const el = root.querySelector(`[data-block="${key}"]`);
    if (!el || el.hidden) continue;
    const r = readForm(el, fields);
    Object.assign(values, r.values);
    valid = valid && r.valid;
  }
  if (!valid) $$('.invalid input, .invalid select, .invalid textarea', root)[0]?.focus();
  return { values, valid };
}

/** The API body for the person + extras: the other phone becomes altPhones[]. */
export const personBody = ({ altPhone, ...v }) => ({ ...v, altPhones: altPhone ? [altPhone] : [] });
