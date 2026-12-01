// Offline address suggestions. No geolocation request or third-party address lookup.
export const CONTACT_LOCATION_SOURCES = {
  counties: "https://kdsp.devolution.go.ke/counties",
  towns: "https://www.devolution.go.ke/county-information/",
  phones: "https://www.ca.go.ke/sites/default/files/CA/Numbering%20Plan/Telecommunication%20Numbering%20Plan%20for%20Kenya%20May%202025.pdf",
};
const countyRows = [
  ["001","Mombasa","Mombasa"],["002","Kwale","Kwale"],["003","Kilifi","Kilifi"],["004","Tana River","Hola"],["005","Lamu","Lamu"],["006","Taita Taveta","Mwatate"],
  ["007","Garissa","Garissa"],["008","Wajir","Wajir"],["009","Mandera","Mandera"],["010","Marsabit","Marsabit"],["011","Isiolo","Isiolo"],["012","Meru","Meru"],
  ["013","Tharaka Nithi","Kathwana"],["014","Embu","Embu"],["015","Kitui","Kitui"],["016","Machakos","Machakos"],["017","Makueni","Wote"],["018","Nyandarua","Ol Kalou"],
  ["019","Nyeri","Nyeri"],["020","Kirinyaga","Kerugoya","Kutus"],["021","Murang'a","Murang'a"],["022","Kiambu","Kiambu"],["023","Turkana","Lodwar"],["024","West Pokot","Kapenguria"],
  ["025","Samburu","Maralal"],["026","Trans Nzoia","Kitale"],["027","Uasin Gishu","Eldoret"],["028","Elgeyo Marakwet","Iten"],["029","Nandi","Kapsabet"],["030","Baringo","Kabarnet"],
  ["031","Laikipia","Nanyuki"],["032","Nakuru","Nakuru"],["033","Narok","Narok"],["034","Kajiado","Kajiado"],["035","Kericho","Kericho"],["036","Bomet","Bomet"],
  ["037","Kakamega","Kakamega"],["038","Vihiga","Mbale"],["039","Bungoma","Bungoma"],["040","Busia","Busia"],["041","Siaya","Siaya"],["042","Kisumu","Kisumu"],
  ["043","Homa Bay","Homa Bay"],["044","Migori","Migori"],["045","Kisii","Kisii"],["046","Nyamira","Nyamira"],["047","Nairobi","Nairobi"],
];
export const KENYA_COUNTIES = countyRows.map(([code,name,...towns]) => ({code,name,towns})).sort((a,b)=>a.name.localeCompare(b.name));
const clean = text => String(text || "").trim();
const key = text => clean(text).toLowerCase().replace(/[’']/g,"").replace(/[–-]/g," ").replace(/\s+/g," ").replace(/ county$/," ").trim();
export function findCounty(name) { const k=key(name)==="nairobi city"?"nairobi":key(name);return KENYA_COUNTIES.find(c=>key(c.name)===k || c.code===clean(name)) || null; }
export function formatSiteLocation({area="",county="",country="Kenya"}={}) {
  const parts=[clean(area),findCounty(county)?.name || clean(county)].filter(Boolean);
  return parts.filter((part,index)=>parts.findIndex(other=>key(other)===key(part))===index).join(", ") + (parts.length && country && key(country)!=="kenya" ? `, ${clean(country)}` : "");
}
export function updateLocationRecord(previous={},patch={}) {
  const allowed=Object.fromEntries(["location","country","county","area"].filter(k=>Object.hasOwn(patch,k)).map(k=>[k,String(patch[k]??"")]));
  if(Object.hasOwn(allowed,"county"))allowed.county=findCounty(allowed.county)?.name || allowed.county;
  const next={...previous,...allowed};
  if(!Object.hasOwn(allowed,"location") && (!clean(previous.location) || previous.location===formatSiteLocation(previous)))next.location=formatSiteLocation(next);
  return next;
}
export function locationSuggestions(county="") {
  const selected=findCounty(county);
  return (selected?[selected]:KENYA_COUNTIES).flatMap(c=>[...new Set([c.name,...c.towns.map(area=>formatSiteLocation({area,county:c.name}))])].map(label=>({label,county:c.name,area:label===c.name?"":c.towns.find(area=>formatSiteLocation({area,county:c.name})===label)||""})));
}
export const CALLING_CODES = [{code:"+254",name:"Kenya"},{code:"+256",name:"Uganda"},{code:"+255",name:"Tanzania"},{code:"+250",name:"Rwanda"},{code:"+27",name:"South Africa"}];
export function normalizeContactPhone(raw="",callingCode="+254") {
  const text=clean(raw);
  if(!text)return {valid:true,empty:true,value:"",message:""};
  if(!/^[+\d\s().-]+$/.test(text))return {valid:false,empty:false,value:text,message:"Use digits and a country code; extensions and letters need a separate note."};
  let digits=text.replace(/[\s().-]/g,"");
  if(digits.startsWith("00"))digits="+"+digits.slice(2);
  if(!digits.startsWith("+")) {
    if(callingCode==="INTERNATIONAL")return {valid:false,empty:false,value:text,message:"Start an international number with + and its country code."};
    const prefix=callingCode.replace("+","");
    if(digits.startsWith(prefix) && digits.length>10)digits="+"+digits;
    else digits=callingCode+digits.replace(/^0/,"");
  }
  if(!/^\+[1-9]\d{6,14}$/.test(digits))return {valid:false,empty:false,value:text,message:"Enter a complete international number of at most 15 digits."};
  const known=CALLING_CODES.find(c=>digits.startsWith(c.code));
  const national=known?digits.slice(known.code.length):null;
  if(known?.code==="+254" && (!/^[1-9]\d{6,8}$/.test(national) || /^[17]/.test(national)&&national.length!==9))return {valid:false,empty:false,value:text,message:"Check the Kenyan number: mobiles need 9 digits after +254; omit the leading 0."};
  if(known && known.code!=="+254" && !/^[1-9]\d{8}$/.test(national))return {valid:false,empty:false,value:text,message:`Check the number: enter 9 digits after ${known.code}, without the leading 0.`};
  return {valid:true,empty:false,value:digits,callingCode:known?.code||"INTERNATIONAL",message:"Format checked; the number's ownership or reachability is not verified."};
}
export function splitContactPhone(value="",preferred="+254") {
  const text=clean(value),compact=text.replace(/[\s().-]/g,"").replace(/^00/,"+");
  const known=CALLING_CODES.find(c=>compact.startsWith(c.code));
  if(known)return {code:known.code,national:compact.slice(known.code.length)};
  if(compact.startsWith("+"))return {code:"INTERNATIONAL",national:text};
  return {code:CALLING_CODES.some(c=>c.code===preferred)?preferred:"+254",national:text};
}
export const IDENTITY_FIELDS=["client","location","country","county","area","contactPhone","contactEmail","phoneCountryCode"];
export const SHARED_PROJECT_FIELDS=[...IDENTITY_FIELDS,"phase","monthlyBill","siteType"];
export function projectIdentityToSurvey(patch={}) {
  const mapping={client:"clientName",location:"siteAddress",country:"country",county:"county",area:"area",contactPhone:"phone",contactEmail:"email",phoneCountryCode:"phoneCountryCode",phase:"phaseType",monthlyBill:"monthlyBill",siteType:"siteType"};
  return Object.fromEntries(Object.entries(mapping).filter(([k])=>Object.hasOwn(patch,k)).map(([k,v])=>[v,patch[k]]));
}
export function resolveSavedIdentity(project={},survey={}) {
  const legacy=String(project.clientContact||"");
  const value=(k,fallback="")=>Object.hasOwn(project,k)?String(project[k]??""):String(fallback??"");
  const phone=value("contactPhone",survey.phone || (!legacy.includes("@")?legacy:""));
  return {client:value("client",survey.clientName),location:value("location",survey.siteAddress),country:value("country",survey.country||"Kenya"),county:value("county",survey.county),area:value("area",survey.area),
    contactPhone:phone,contactEmail:value("contactEmail",survey.email || (legacy.includes("@")?legacy:"")),phoneCountryCode:value("phoneCountryCode",survey.phoneCountryCode || splitContactPhone(phone).code)};
}
