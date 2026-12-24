'use strict';
// Certificat local pour ouvrir l'appli en https sur l'iPhone (partage des clips en 1 geste,
// écran qui reste allumé). L'appli crée sa propre « autorité » une fois, installée sur l'iPhone,
// puis un certificat pour les adresses du PC, refait tout seul si l'adresse change.
// L'autorité est limitée aux adresses de réseau local : elle ne peut servir pour aucun site Internet.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const forge = require('node-forge');

const pki = forge.pki;
const DAY = 86400000;

function newKeys() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  return { privateKey: pki.privateKeyFromPem(privateKey), publicKey: pki.publicKeyFromPem(publicKey) };
}
const serial = () => '01' + crypto.randomBytes(15).toString('hex'); // positif

// Contrainte de noms (RFC 5280) : seulement 10/8, 172.16/12, 192.168/16, 169.254/16, 100.64/10, 127/8 et « localhost »
function nameConstraints() {
  const A = forge.asn1, ip = (a, m) => A.create(A.Class.UNIVERSAL, A.Type.SEQUENCE, true, [
    A.create(A.Class.CONTEXT_SPECIFIC, 7, false, String.fromCharCode(...a, ...m)),
  ]);
  const subtrees = [
    ip([10, 0, 0, 0], [255, 0, 0, 0]), ip([172, 16, 0, 0], [255, 240, 0, 0]), ip([192, 168, 0, 0], [255, 255, 0, 0]),
    ip([169, 254, 0, 0], [255, 255, 0, 0]), ip([100, 64, 0, 0], [255, 192, 0, 0]), ip([127, 0, 0, 0], [255, 0, 0, 0]),
    A.create(A.Class.UNIVERSAL, A.Type.SEQUENCE, true, [A.create(A.Class.CONTEXT_SPECIFIC, 2, false, 'localhost')]),
  ];
  const nc = A.create(A.Class.UNIVERSAL, A.Type.SEQUENCE, true, [A.create(A.Class.CONTEXT_SPECIFIC, 0, true, subtrees)]);
  return { id: '2.5.29.30', critical: false, value: A.toDer(nc).getBytes() };
}

function makeCA() {
  const keys = newKeys(), cert = pki.createCertificate();
  cert.publicKey = keys.publicKey; cert.serialNumber = serial();
  cert.validity.notBefore = new Date(Date.now() - DAY); cert.validity.notAfter = new Date(Date.now() + 3650 * DAY);
  const attrs = [{ name: 'commonName', value: 'Zapp Media Live (ce PC)' }, { name: 'organizationName', value: 'Zapp Media Live' }];
  cert.setSubject(attrs); cert.setIssuer(attrs);
  cert.setExtensions([
    { name: 'basicConstraints', cA: true, critical: true },
    { name: 'keyUsage', keyCertSign: true, cRLSign: true, critical: true },
    { name: 'subjectKeyIdentifier' },
    nameConstraints(),
  ]);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  return { cert, key: keys.privateKey };
}

function makeLeaf(ca, ips) {
  const keys = newKeys(), cert = pki.createCertificate();
  cert.publicKey = keys.publicKey; cert.serialNumber = serial();
  // iPhone : 825 jours maximum pour un certificat de serveur
  cert.validity.notBefore = new Date(Date.now() - DAY); cert.validity.notAfter = new Date(Date.now() + 800 * DAY);
  cert.setSubject([{ name: 'commonName', value: 'Zapp Media Live serveur local' }]);
  cert.setIssuer(ca.cert.subject.attributes);
  cert.setExtensions([
    { name: 'basicConstraints', cA: false },
    { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, critical: true },
    { name: 'extKeyUsage', serverAuth: true },
    { name: 'subjectAltName', altNames: [...ips.map((ip) => ({ type: 7, ip })), { type: 7, ip: '127.0.0.1' }, { type: 2, value: 'localhost' }] },
    { name: 'authorityKeyIdentifier', keyIdentifier: ca.cert.generateSubjectKeyIdentifier().getBytes() },
  ]);
  cert.sign(ca.key, forge.md.sha256.create());
  return { cert, key: keys.privateKey };
}

// Renvoie { key, cert, caDer } en PEM/DER ; ne refait que ce qui manque ou a changé.
// seules les adresses de réseau local sont permises par l'autorité : une autre ferait refuser tout le certificat
const LOCAL = /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;
function ensureCerts(dir, ipList) {
  fs.mkdirSync(dir, { recursive: true });
  const ips = [...new Set(ipList)].filter((ip) => LOCAL.test(ip) && ip !== '127.0.0.1').sort();
  const F = (n) => path.join(dir, n);
  let ca;
  try { ca = { cert: pki.certificateFromPem(fs.readFileSync(F('autorite.crt'), 'utf8')), key: pki.privateKeyFromPem(fs.readFileSync(F('autorite.key'), 'utf8')) }; } catch (e) { ca = null; }
  if (!ca || ca.cert.validity.notAfter.getTime() < Date.now() + 30 * DAY) {
    ca = makeCA();
    fs.writeFileSync(F('autorite.crt'), pki.certificateToPem(ca.cert));
    fs.writeFileSync(F('autorite.key'), pki.privateKeyToPem(ca.key), { mode: 0o600 });
    try { fs.unlinkSync(F('serveur.json')); } catch (e) { /* rien */ }
  }
  let meta = null;
  try { meta = JSON.parse(fs.readFileSync(F('serveur.json'), 'utf8')); } catch (e) { /* à faire */ }
  if (!meta || JSON.stringify(meta.ips) !== JSON.stringify(ips) || meta.until < Date.now() + 30 * DAY || !fs.existsSync(F('serveur.crt'))) {
    const leaf = makeLeaf(ca, ips);
    fs.writeFileSync(F('serveur.crt'), pki.certificateToPem(leaf.cert));
    fs.writeFileSync(F('serveur.key'), pki.privateKeyToPem(leaf.key), { mode: 0o600 });
    fs.writeFileSync(F('serveur.json'), JSON.stringify({ ips, until: leaf.cert.validity.notAfter.getTime() }));
  }
  const caDer = Buffer.from(forge.asn1.toDer(pki.certificateToAsn1(ca.cert)).getBytes(), 'binary');
  return { key: fs.readFileSync(F('serveur.key'), 'utf8'), cert: fs.readFileSync(F('serveur.crt'), 'utf8'), caDer, caPem: pki.certificateToPem(ca.cert) };
}

module.exports = { ensureCerts };
