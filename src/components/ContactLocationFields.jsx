import React, { useEffect, useId, useRef, useState } from "react";
import { KENYA_COUNTIES, findCounty, locationSuggestions, updateLocationRecord, CALLING_CODES, normalizeContactPhone, splitContactPhone } from "../utils/contactLocation.js";
import "./ContactLocationFields.css";

export function PhoneField({ value = "", callingCode = "+254", onChange, onCodeChange, label = "Phone number", required = false }) {
  const initial = splitContactPhone(value, callingCode);
  const [code, setCode] = useState(initial.code);
  const [draft, setDraft] = useState(initial.national);
  const [touched, setTouched] = useState(false);
  const sent = useRef(value);
  const id = useId();
  useEffect(() => {
    if (value === sent.current) return;
    const next = splitContactPhone(value, callingCode);
    setCode(next.code); setDraft(next.national); sent.current = value;
  }, [value, callingCode]);
  const status = normalizeContactPhone(draft, code);
  const send = (text, nextCode = code) => {
    const normalized = normalizeContactPhone(text, nextCode);
    const next = normalized.valid ? normalized.value : text;
    sent.current = next; onChange(next);
  };
  return <div className="cl-phone">
    <label htmlFor={id}>{label}{required ? " *" : ""}</label>
    <div className="cl-phone-row">
      <label className="cl-code"><span className="cl-sr">Phone country code</span>
        <select value={code} onChange={e => {
          const next = e.target.value; setCode(next); onCodeChange?.(next); send(draft, next);
        }}>
          {CALLING_CODES.map(c => <option key={c.code} value={c.code}>{c.name} ({c.code})</option>)}
          <option value="INTERNATIONAL">Other international</option>
        </select>
      </label>
      <input id={id} type="tel" autoComplete="tel-national" inputMode="tel" value={draft}
        aria-required={required} aria-invalid={touched && !status.valid} aria-describedby={id + "-hint"}
        onChange={e => { setDraft(e.target.value); send(e.target.value); }}
        onBlur={() => {
          setTouched(true);
          if (status.valid && !status.empty) {
            const next = splitContactPhone(status.value, code);
            setDraft(next.national); setCode(next.code); send(next.national, next.code);
          }
        }} placeholder={code === "INTERNATIONAL" ? "+ country code and number" : "e.g. 0712 345 678"} />
    </div>
    <small id={id + "-hint"} className={touched && !status.valid ? "cl-error" : ""}>
      {touched && !status.valid ? status.message : status.valid && !status.empty
        ? `Saved format: ${status.value}` : "Choose a country code. A local number or a full + international number is accepted."}
    </small>
  </div>;
}

export function LocationFields({ value = {}, onChange, label = "Location / Site Name", required = false }) {
  const id = useId();
  const country = value.country ?? "Kenya";
  const kenya = country.trim().toLowerCase() === "kenya";
  const county = findCounty(value.county);
  const suggestions = kenya ? locationSuggestions(value.county) : [];
  const update = patch => {
    const next = updateLocationRecord({ ...value, country }, patch);
    onChange(Object.fromEntries(["country", "county", "area", "location"].map(k => [k, next[k] || ""])));
  };
  return <div className="cl-location">
    <label className="cl-field"><span>Country / region</span>
      <input autoComplete="country-name" value={country} onChange={e => update({ country: e.target.value })} />
    </label>
    <label className="cl-field"><span>County</span>
      <select value={county?.name || value.county || ""} disabled={!kenya}
        onChange={e => update({ county: e.target.value, area: "" })}>
        <option value="">Select county</option>
        {value.county && !county && <option value={value.county}>{value.county} (existing entry)</option>}
        {KENYA_COUNTIES.map(c => <option key={c.code} value={c.name}>{c.name}</option>)}
      </select>
    </label>
    <label className="cl-field"><span>Town / area</span>
      <input list={id + "-towns"} value={value.area || ""} onChange={e => update({ area: e.target.value })}
        placeholder={county ? `Type an area in ${county.name}` : "Enter town or neighbourhood"} />
      <datalist id={id + "-towns"}>{(county?.towns || []).map(t => <option value={t} key={t} />)}</datalist>
    </label>
    <label className="cl-field cl-address"><span>{label}{required ? " *" : ""}</span>
      <input list={id + "-locations"} autoComplete="street-address" value={value.location || ""} aria-required={required}
        onChange={e => {
          const picked = suggestions.find(s => s.label === e.target.value);
          update({ location: e.target.value, ...(picked ? { county: picked.county, area: picked.area } : {}) });
        }} placeholder="Type a county, suggested town, or full site address" />
      <datalist id={id + "-locations"}>{suggestions.map(s => <option key={s.label} value={s.label} />)}</datalist>
    </label>
    <small className="cl-address">{kenya
      ? "Choose from all 47 counties. Town suggestions start with county headquarters; any neighbourhood or full site address can be entered. Existing custom addresses are preserved."
      : "Enter the town and site address manually for this country."} Address choices do not change PSH or the selected solar-resource profile.</small>
  </div>;
}
