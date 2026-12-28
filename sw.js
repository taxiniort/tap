/* Mode hors connexion : garde une copie du site sur l'appareil.
   Avec du réseau, la dernière version en ligne est toujours prise en premier :
   rien à modifier ici quand vous mettez à jour les autres fichiers.
   Si vous ajoutez un fichier au site, ajoutez-le à la liste ci-dessous. */

const CACHE = 'tap-v1';
const DELAI_RESEAU = 4000; // au-delà (réseau trop faible), on utilise la copie

const FICHIERS = [
    './',
    'index.html',
    'style.css',
    'constantes.js',
    'script.js',
    'favicon.svg',
    'manifest.webmanifest',
    'icone-180.png',
    'icone-192.png',
    'icone-512.png',
    'remise_hospit.png',
    'remise_consult.png',
    'CPTS79.pdf'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE)
            .then(cache => cache.addAll(FICHIERS.map(f => new Request(f, { cache: 'reload' }))))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then(noms => Promise.all(noms.filter(n => n.startsWith('tap-') && n !== CACHE).map(n => caches.delete(n))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    // Les prix des carburants et les cartes viennent d'autres sites : jamais gardés ici
    if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;

    const reseau = fetch(request.url, { cache: 'no-cache' }).then(async (reponse) => {
        if (reponse.ok) {
            const cache = await caches.open(CACHE);
            await cache.put(request.url.split(/[?#]/)[0], reponse.clone());
        }
        return reponse;
    });
    event.waitUntil(reseau.catch(() => { /* hors connexion */ }));
    event.respondWith(repondre(request, reseau));
});

async function repondre(request, reseau) {
    const delai = new Promise((_, refuser) => setTimeout(() => refuser(new Error('Réseau trop lent')), DELAI_RESEAU));
    try {
        return await Promise.race([reseau, delai]);
    } catch (_) {
        const copie = await caches.match(request.url.split(/[?#]/)[0]);
        return copie || reseau;
    }
}
