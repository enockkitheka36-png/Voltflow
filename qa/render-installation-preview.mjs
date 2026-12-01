import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {buildInstallationDesign, installationScheduleCsv, INSTALLATION_STEPS} from '../src/utils/installationDesign.js';
import {sourceManifest} from '../scripts/lib/buildProvenance.mjs';
const require=createRequire('C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/probe.cjs');
const sharp=require('sharp');
const out='qa/installation-preview-20261106';
fs.mkdirSync(path.join(out,'frames'),{recursive:true});
const input={
  project:{client:'SYNTHETIC technical example',systemType:'Solar PV – Hybrid',panelW:430,moduleVoc:40,moduleVmp:33,moduleIsc:14,moduleImp:13,tempCoeffVoc:-.003,minTemp:0,inverterMaxDcV:600,inverterMpptCount:2,inverterStringsPerMppt:1,dcCableSizeMm2:6,dcCableLengthM:20,acCableSizeMm2:10,acCableLengthM:15},
  sizing:{panels:12,actualKwp:5.16,inverterKw:5,batteryKwh:10.24,acCurrent:21.74,dcDropPct:.03,acDropPct:.01,batteryInputA:110,bmsMaxDischargeA:100},
  stringPlan:{strings:[{id:'S1',panelCount:6,mpptNumber:1,roofFaceName:'East'},{id:'S2',panelCount:6,mpptNumber:2,roofFaceName:'West'}]},
  panelLayout:{estimatedPanelsThatFit:16},roofGeometry:{roofAreaUsableM2:42,roofPitchDeg:15},simulation:{},
  accessoriesBoQ:{categories:{dc:[{itemCode:'DC-01',name:'PV cable — synthetic quantity only',qty:25,unit:'m',source:'synthetic fixture'}]}},onNavigate:()=>{},
};
const server=await createServer({configFile:false,plugins:[react()],cacheDir:path.resolve('qa/.installation-render-cache'),server:{middlewareMode:true,watch:null},appType:'custom'});
try{
  const {default:Component}=await server.ssrLoadModule('/src/components/InstallationDesigner.jsx');
  const warnings=[];const originalError=console.error;let html;
  console.error=(...args)=>{warnings.push(args.join(' '));originalError(...args);};
  try{html=renderToStaticMarkup(React.createElement(Component,input));}finally{console.error=originalError;}
  if(warnings.some(s=>/title element|hydration/i.test(s)))throw new Error('Installation SVG emitted a title/hydration warning');
  const extracted=html.match(/<svg\b[\s\S]*?<\/svg>/)?.[0];
  if(!extracted || !html.includes('Download technical schedule (CSV)') || !html.includes('String and MPPT schedule'))throw new Error('Installation render missing expected design sections');
  const full=extracted.replace('<svg ','<svg data-export="yes" ');
  fs.writeFileSync(out+'/synthetic-installation.svg',full);
  await sharp(Buffer.from(full),{density:144}).png().toFile(out+'/synthetic-installation.png');
  const model=buildInstallationDesign(input);
  fs.writeFileSync(out+'/synthetic-technical-schedule.csv',installationScheduleCsv(model));
  const frameFiles=[];
  for(let stage=0;stage<8;stage++){
    const hidden=Array.from({length:8},(_,n)=>n>stage?`.iw-part[data-install-stage="${n}"]{opacity:.12!important}`:'').join('');
    const override=`<style>.iw-part{opacity:1!important;transition:none!important}.iw-active-wire{animation:none!important;stroke-dashoffset:0!important}${hidden}.iw-current .iw-node-box{stroke:#a7bdcc;stroke-width:1.6}.iw-part[data-install-stage="${stage}"] .iw-node-box{stroke:#087c70;stroke-width:3}</style>`;
    const stageText=INSTALLATION_STEPS[stage].title.replaceAll('&','&amp;');
    const frame=extracted.replace('</svg>',override+`<rect x="25" y="660" width="1190" height="64" rx="8" fill="#e7f5ef"/><text x="40" y="684" font-family="Arial,sans-serif" font-size="17" font-weight="700" fill="#18374c">Stage ${stage+1} / 8 — ${stageText}</text><text x="40" y="708" font-family="Arial,sans-serif" font-size="12" fill="#526b7e">Synthetic design walkthrough. Not a construction or energisation sequence.</text></svg>`);
    const file=`${out}/frames/stage-${stage+1}.png`;
    await sharp(Buffer.from(frame)).resize(1240,735).png().toFile(file);frameFiles.push(file);
  }
  fs.writeFileSync(out+'/render-results.json',JSON.stringify({renderedAt:new Date().toISOString(),sourceFingerprint:sourceManifest(process.cwd()).sourceFingerprint,synthetic:true,derivedFromCurrentReactComponent:true,stages:8,intentionalConflicts:['BMS_CURRENT','DC_DROP'],modelConflicts:model.conflicts,frameFiles,scope:'Server-rendered component and derived SVG/PNG frames. Does not replace browser playback, mobile, layer and download runtime checks.'},null,2));
  console.log(JSON.stringify({out,frames:frameFiles.length,conflicts:model.conflicts,render:'PASS'},null,2));
}finally{await server.close();}
