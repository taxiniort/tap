/* ==========================================================================
   INITIALISATION AU CHARGEMENT DU DOM
   ========================================================================== */

// Attend que le HTML soit totalement chargé avant d'exécuter le script
window.addEventListener('DOMContentLoaded', () => {
    // Affiche le dernier département choisi, avec ses tarifs, puis surveille les modifications
    initialiserDepartements();
    document.getElementById('tab_params').addEventListener('change', enregistrerTarifs);
});

/* ==========================================================================
   TARIFS PERSONNALISÉS (conservés sur l'appareil)
   ========================================================================== */

// Champs de l'onglet Paramètres : même nom dans constantes.js et dans index.html
const CHAMPS_TARIFS = ['tarifA', 'tarifB', 'tarifC', 'tarifD', 'heureAttente', 'heureAttenteNuit', 'priseChargeTAXI',
    'tarifKmCPAM', ...Object.keys(TAP_NATIONAL)];

let departement = DEPARTEMENT_PAR_DEFAUT;

// Tarifs officiels du département choisi
function tarifsOfficiels() {
    const dep = DEPARTEMENTS[departement];
    const tarifs = { ...TAP_NATIONAL, ...dep };
    tarifs.heureAttenteNuit ??= dep.heureAttente; // sans tarif de nuit : même tarif que le jour
    return Object.fromEntries(CHAMPS_TARIFS.map(id => [id, tarifs[id]]));
}

// Chaque département garde ses propres tarifs personnalisés
function cleTarifs() {
    return departement === '79' ? 'tap_tarifs' : `tap_tarifs_${departement}`;
}

/**
 * Enregistre uniquement les tarifs différents de constantes.js, avec la valeur officielle
 * du moment : si celle-ci change plus tard, le tarif personnalisé est abandonné.
 */
function enregistrerTarifs() {
    const perso = {};
    for (const [id, officiel] of Object.entries(tarifsOfficiels())) {
        const valeur = parseFloat(document.getElementById(id).value);
        if (valeur >= 0 && valeur !== officiel) perso[id] = { valeur, officiel };
    }
    try {
        localStorage.setItem(cleTarifs(), JSON.stringify(perso));
    } catch (_) { /* stockage indisponible (navigation privée) : tarifs valables pour cette visite */ }
    majMessageTarifs(Object.keys(perso).length);
}

/**
 * Remplit l'onglet Paramètres : tarifs officiels du département, puis tarifs personnalisés
 */
function restaurerTarifs() {
    const officiels = tarifsOfficiels();
    for (const [id, officiel] of Object.entries(officiels)) {
        document.getElementById(id).value = officiel;
    }

    let perso = null;
    try {
        perso = JSON.parse(localStorage.getItem(cleTarifs()));
    } catch (_) { /* rien d'exploitable */ }

    let nb = 0;
    for (const [id, tarif] of Object.entries(perso || {})) {
        if (tarif && id in officiels && tarif.officiel === officiels[id] && tarif.valeur >= 0) {
            document.getElementById(id).value = tarif.valeur;
            nb++;
        }
    }
    majMessageTarifs(nb);
}

/**
 * Remet les tarifs officiels de constantes.js
 */
function retablirTarifs() {
    for (const [id, officiel] of Object.entries(tarifsOfficiels())) {
        document.getElementById(id).value = officiel;
    }
    enregistrerTarifs();
}

function majMessageTarifs(nb) {
    document.getElementById('messageTarifs').textContent = nb
        ? `⚠️ ${nb} tarif(s) personnalisé(s) sur cet appareil.`
        : 'Tarifs officiels du site.';
}

/* ==========================================================================
   GESTION DES ONGLETS
   ========================================================================== */

/**
 * Gère le basculement visuel entre les différents onglets de l'application
 */
function openTab(tabId, event) {
    // Supprime la classe 'active' de tous les contenus et de tous les boutons d'onglets
    document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.tab').forEach(el => el.classList.remove('active'));

    // Ajoute la classe 'active' au contenu correspondant et au bouton cliqué
    document.getElementById(tabId).classList.add('active');
    if (event) event.currentTarget.classList.add('active');

    // Les tarifs ont pu être modifiés depuis le dernier affichage
    if (tabId === 'tab_graph') dessinerGraphiques();
    if (tabId === 'tab_finess') preparerAnnuaire();

    // Section commentée : Possibilité de réinitialiser les badges (Consult/Hospit) au changement d'onglet
    /* const bandes = document.querySelectorAll(".type-bande");
        bandes.forEach(b => {
            b.textContent = "";
            b.style.display = "none";
            b.classList.remove("consultation", "hospitalisation");
        });*/
}

/* ==========================================================================
   MOTEUR DE CALCUL
   ========================================================================== */

/**
 * Fonction centrale qui calcule les tarifs théoriques Taxi et CPAM (TAP)
 * @param {Object} passager - Objet contenant les infos de la course (dist, durée, nuit, zone)
 * @returns {Object|null} - Objet avec les totaux ou null si la saisie est incorrecte
 */
function calculerTarif(passager) {
    // Récupère les valeurs numériques actuelles dans l'onglet Paramètres (pour permettre les tests de tarifs)
    const tarifA = parseFloat(document.getElementById('tarifA').value);
    const tarifB = parseFloat(document.getElementById('tarifB').value);
    const tarifC = parseFloat(document.getElementById('tarifC').value);
    const tarifD = parseFloat(document.getElementById('tarifD').value);
    const tarifKmCPAM = parseFloat(document.getElementById('tarifKmCPAM').value);
    const priseChargeTAXI = parseFloat(document.getElementById('priseChargeTAXI').value);
    const priseChargeCPAM = parseFloat(document.getElementById('priseChargeCPAM').value);
    const suppAireMetro = parseFloat(document.getElementById('suppAireMetro').value);
    const suppCourteDistance = parseFloat(document.getElementById('suppCourteDistance').value);
    const majo50etPlus = parseFloat(document.getElementById('majo50etPlus').value);
    const majoMoins50 = parseFloat(document.getElementById('majoMoins50').value);

    // Extraction et sécurisation des données du passager
    const distance = Math.abs(parseFloat(passager.distance)) || 0;
    const dureeAttente = Math.abs(parseFloat(passager.dureeAttente)) || 0;
    const tarifNuit = passager.tarifNuit || false;
    // Attente : tarif de nuit si toute la course est de nuit. Conversion tarif horaire en tarif minute
    const tarifMinute = parseFloat(document.getElementById(tarifNuit ? 'heureAttenteNuit' : 'heureAttente').value) / 60;
	const tarifNuitDemi = passager.tarifNuitDemi || false;
    const aireMetro = passager.aireMetro || false;

    // Sécurité : si pas de distance, pas de calcul
    if (distance <= 0) return null;

    let suppGdeVille = aireMetro ? suppAireMetro : 0;
    let totalTaxi = 0;
    let totalCPAM = 0;
    let textType = "";

    if (dureeAttente <= 0) {
        /* CAS 1 : HOSPITALISATION (Géré comme un Aller simple en Taxi) */
        textType = "Hospitalisation";
        // En Taxi : Prise en charge + distance x tarif (C jour / D nuit)
        totalTaxi = !tarifNuit
            ? priseChargeTAXI + distance * tarifC
            : priseChargeTAXI + distance * tarifD;

        // En CPAM : Application de la majoration réglementaire (taux différent selon < ou > 50km)
        // Les 4 premiers km sont inclus dans la prise en charge
        const kmFactures = Math.max(0, distance - 4);
        if (distance < 50) {
            totalCPAM = priseChargeCPAM + kmFactures * tarifKmCPAM * majoMoins50;
        } else {
            totalCPAM = priseChargeCPAM + kmFactures * tarifKmCPAM * majo50etPlus;
        }
        totalCPAM += suppGdeVille;
        totalCPAM *= (tarifNuit ? 1.5 : 1); // Majoration nuit CPAM (+50%)
    } else {
        /* CAS 2 : CONSULTATION (Géré comme un Aller/Retour avec attente) */
        textType = "Consultation";
        // En Taxi : Prise en charge + (distance x 2 x tarif A/B) + coût de l'attente
		if (tarifNuitDemi && !tarifNuit) {
			// 1 trajet A + 1 trajet B
			totalTaxi = priseChargeTAXI + (distance * tarifA) + (distance * tarifB) + (dureeAttente * tarifMinute);
		} else {
			totalTaxi = !tarifNuit
				? priseChargeTAXI + (distance * 2 * tarifA) + (dureeAttente * tarifMinute)
				: priseChargeTAXI + (distance * 2 * tarifB) + (dureeAttente * tarifMinute);
		}
		
		let baseUnTrajetCPAM = priseChargeCPAM + suppGdeVille + (Math.max(0, distance - 4) * tarifKmCPAM);
		
		if (tarifNuitDemi && !tarifNuit) {
			// 1 trajet Jour (x1) + 1 trajet Nuit (x1.5) = Base x 2.5
			totalCPAM = baseUnTrajetCPAM + (baseUnTrajetCPAM * 1.5);
		} else {
			// Soit tout Jour (x2), soit tout Nuit (x3)
			totalCPAM = (baseUnTrajetCPAM * (tarifNuit ? 1.5 : 1)) * 2;
		}
    }

    // Supplément courte distance : pour chaque trajet de moins de 10 km, non cumulable avec
    // l'aire métropolitaine. Ajouté après la nuit, car il n'est pas majoré de 50 %.
    const courteDistance = distance < 10 && !aireMetro
        ? suppCourteDistance * (dureeAttente > 0 ? 2 : 1)
        : 0;
    totalCPAM += courteDistance;

    /* DÉTAIL : lignes affichées sous le résultat. Leur somme est égale aux totaux ci-dessus. */
    const consult = dureeAttente > 0;
    const demiNuit = consult && tarifNuitDemi && !tarifNuit;
    const nbTrajets = consult ? 2 : 1;
    const fois = consult ? '2 × ' : '';
    const kmFactures = Math.max(0, distance - 4);

    const lignesTaxi = [['Prise en charge', priseChargeTAXI]];
    if (!consult) {
        const [lettre, prix] = tarifNuit ? ['D', tarifD] : ['C', tarifC];
        lignesTaxi.push([`${nombre(distance)} km × ${euros(prix)} (tarif ${lettre})`, distance * prix]);
    } else {
        if (demiNuit) {
            lignesTaxi.push([`${nombre(distance)} km × ${euros(tarifA)} (tarif A)`, distance * tarifA]);
            lignesTaxi.push([`${nombre(distance)} km × ${euros(tarifB)} (tarif B)`, distance * tarifB]);
        } else {
            const [lettre, prix] = tarifNuit ? ['B', tarifB] : ['A', tarifA];
            lignesTaxi.push([`2 × ${nombre(distance)} km × ${euros(prix)} (tarif ${lettre})`, 2 * distance * prix]);
        }
        lignesTaxi.push([`Attente ${nombre(dureeAttente)} min (${euros(tarifMinute * 60)}/h)`, dureeAttente * tarifMinute]);
    }

    const lignesCPAM = [[`${fois}Prise en charge (4 km inclus)`, nbTrajets * priseChargeCPAM]];
    if (kmFactures > 0) {
        lignesCPAM.push([`${fois}${nombre(kmFactures)} km × ${euros(tarifKmCPAM)}`, nbTrajets * kmFactures * tarifKmCPAM]);
        if (!consult) {
            const majo = distance < 50 ? majoMoins50 : majo50etPlus;
            lignesCPAM.push([`Majoration km hospitalisation +${nombre((majo - 1) * 100)} %`, kmFactures * tarifKmCPAM * (majo - 1)]);
        }
    }
    if (suppGdeVille) lignesCPAM.push([`${fois}Supplément aire métropolitaine`, nbTrajets * suppGdeVille]);
    if (tarifNuit || demiNuit) {
        const horsNuit = lignesCPAM.reduce((somme, l) => somme + l[1], 0);
        lignesCPAM.push([`Majoration nuit +50 %${demiNuit ? ' (1 trajet sur 2)' : ''}`, horsNuit * (demiNuit ? 0.25 : 0.5)]);
    }

    if (courteDistance) lignesCPAM.push([`${fois}Supplément moins de 10 km`, courteDistance]);

    return { totalTaxi, totalCPAM, textType, lignesTaxi, lignesCPAM };
}

/* ==========================================================================
   DÉTAIL DU CALCUL, COPIE ET PARTAGE
   ========================================================================== */

// Nombre au format français, sans décimales inutiles : 12.50 → 12,5
function nombre(n) {
    return n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
}

// Montant au format français : 1234.5 → 1 234,50 €
function euros(n) {
    return n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
}

/**
 * Tableau dépliable "Détail du calcul" d'un passager
 */
function htmlDetail(res) {
    const tableau = (titre, lignes, total) => `
        <table>
            <caption>${titre}</caption>
            ${lignes.map(([libelle, montant]) => `<tr><td>${libelle}</td><td>${euros(montant)}</td></tr>`).join('')}
            <tr class="total"><td>Total</td><td>${euros(total)}</td></tr>
        </table>`;
    return `
        <details class="detail-calcul">
            <summary>Détail du calcul</summary>
            ${tableau('🚑 TAP', res.lignesCPAM, res.totalCPAM)}
            ${tableau('🚖 TAXI', res.lignesTaxi, res.totalTaxi)}
        </details>`;
}

/**
 * Même détail, en texte simple pour la copie et le partage
 */
function texteDetail(res) {
    const bloc = (titre, lignes, total) =>
        [titre, ...lignes.map(([libelle, montant]) => `- ${libelle} : ${euros(montant)}`), `Total : ${euros(total)}`].join('\n');
    return `${bloc('Tarif estimé TAP', res.lignesCPAM, res.totalCPAM)}\n\n${bloc('Tarif estimé TAXI', res.lignesTaxi, res.totalTaxi)}`;
}

/**
 * Ajoute les boutons Copier et Partager à la fin d'une zone de résultats
 */
function ajouterBoutonsPartage(zone, texte) {
    const div = document.createElement('div');
    div.className = 'boutons-partage';

    const copier = document.createElement('button');
    copier.type = 'button';
    copier.className = 'pale';
    copier.textContent = 'Copier le détail';
    copier.onclick = async () => {
        copier.textContent = await copierTexte(texte) ? 'Copié ✓' : 'Copie impossible';
        setTimeout(() => { copier.textContent = 'Copier le détail'; }, 2000);
    };
    div.appendChild(copier);

    // Partage du téléphone (SMS, WhatsApp, mail...), absent de certains navigateurs d'ordinateur
    if (navigator.share) {
        const partager = document.createElement('button');
        partager.type = 'button';
        partager.className = 'pale';
        partager.textContent = 'Partager';
        partager.onclick = () => navigator.share({ title: 'Calcul TAPimètre', text: texte }).catch(() => { /* partage annulé */ });
        div.appendChild(partager);
    }
    zone.appendChild(div);
}

async function copierTexte(texte) {
    try {
        await navigator.clipboard.writeText(texte);
        return true;
    } catch (_) {
        // Repli pour les anciens navigateurs
        const zone = document.createElement('textarea');
        zone.value = texte;
        zone.style.cssText = 'position:fixed; opacity:0;';
        document.body.appendChild(zone);
        zone.select();
        const ok = document.execCommand('copy');
        zone.remove();
        return ok;
    }
}

/* ==========================================================================
   LOGIQUE DE L'ONGLET ACCUEIL (Un seul passager)
   ========================================================================== */

/**
 * Récupère les données du formulaire principal et affiche les résultats
 */
function afficherTarifUnPassager() {
    const passager = {
        distance: document.getElementById('distance').value,
        dureeAttente: document.getElementById('dureeAttente').value,
        tarifNuit: document.getElementById('tarifNuit').checked,
		tarifNuitDemi: document.getElementById('tarifNuitDemi').checked,
        aireMetro: document.getElementById('aireMetro').checked
    };

    const resultats = calculerTarif(passager);
    const resultsContainer = document.getElementById('resultsContainer');

    // Gestion de l'erreur si distance vide
    if (!resultats) {
        resultsContainer.innerHTML = `
            <div id="resultTaxi" class="resultBox">Veuillez renseigner la distance totale du trajet ❗</div>
            <div id="resultCPAM" class="resultBox"></div>
            <div id="resultRemise" class="resultBox"></div>
        `;
        majTypeAffichage('');
        return;
    }

    let totalTaxi = resultats.totalTaxi;
    let totalCPAM = resultats.totalCPAM;
    // Calcul du pourcentage de remise par rapport au tarif Taxi standard
    const remise = 100 - (totalCPAM / totalTaxi * 100);
    const texteRemise = remise.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' %';

	let labelType = resultats.textType;
	//if (passager.tarifNuitDemi && !passager.tarifNuit) labelType += " (1/2 Nuit)";
	majTypeAffichage(labelType);

    // Affichage des montants formatés
    resultsContainer.innerHTML = `
        <div id="resultTaxi" class="resultBox">🚖 Tarif estimé TAXI : ${euros(totalTaxi)}</div>
        <div id="resultCPAM" class="resultBox">🚑 Tarif estimé TAP : ${euros(totalCPAM)}</div>
        <div id="resultRemise" class="resultBox">
            ${remise >= 0 
                ? `Remise effective : ${texteRemise}` 
                : `Pas de remise, le tarif TAP est plus intéressant`}
        </div>
        ${htmlDetail(resultats)}
    `;
    ajouterBoutonsPartage(resultsContainer,
        `${labelType}, ${nombre(Math.abs(parseFloat(passager.distance)))} km (dép. ${departement})\n\n${texteDetail(resultats)}`
        + (remise >= 0 ? `\n\nRemise effective : ${texteRemise}` : ''));
}

/* ==========================================================================
   LOGIQUE DU TRANSPORT PARTAGÉ
   ========================================================================== */

const MAX_PASSAGERS = 6; // Limite arbitraire pour éviter les abus d'affichage

/**
 * Lit le nombre de passagers ; renvoie 0 et affiche un message s'il est incorrect
 */
function lireNbPassagers() {
    const nb = Number(document.getElementById('nbPassagers').value);
    if (Number.isInteger(nb) && nb >= 1 && nb <= MAX_PASSAGERS) return nb;

    document.getElementById('resultsPartage').innerHTML =
        `<div class="passenger-result">Le nombre de passagers doit être compris entre 1 et ${MAX_PASSAGERS} ❗</div>`;
    return 0;
}

/**
 * Génère dynamiquement les formulaires de saisie selon le nombre de passagers choisi
 */
function genererFormulairesPassagers() {
    const container = document.getElementById('passengersContainer');
    const nbPassagers = lireNbPassagers();
    if (!nbPassagers) return false;

    // Les résultats affichés ne correspondent plus si le nombre de passagers change
    if (container.children.length !== nbPassagers) {
        document.getElementById('resultsPartage').innerHTML = '';
    }

    // Retire les formulaires en trop, sans toucher aux autres
    while (container.children.length > nbPassagers) container.lastElementChild.remove();

    // Ajoute les formulaires manquants : les saisies déjà faites sont conservées
    for (let i = container.children.length + 1; i <= nbPassagers; i++) {
        const div = document.createElement('div');
        div.className = 'passenger-block';
        div.innerHTML = `
            <h3>⚜ Passager ${i} ⚜</h3>
            <label for="distance_${i}">Distance parcourue (juste l'aller pour une consult)</label>
            <input type="number" id="distance_${i}" step="0.1">

            <label for="dureeAttente_${i}">Durée attente (minutes) pour consult.</label>
            <input type="number" id="dureeAttente_${i}">

            <div class="checkbox-container">
                <input type="checkbox" id="aireMetro_${i}">
                <label for="aireMetro_${i}">Aire métropolitaine</label>
            </div>

            <div class="checkbox-container">
                <input type="checkbox" id="tarifNuit_${i}">
                <label for="tarifNuit_${i}">Tarif nuit</label>
            </div>
			
			<div class="checkbox-container">
				<input type="checkbox" id="tarifNuitDemi_${i}">
				<label for="tarifNuitDemi_${i}">Tarif nuit 1 trajet sur 2 (Consult.)</label>
			</div>
        `;
        container.appendChild(div);
		
		// --- AJOUT ICI : Griser par défaut à la création ---
        const nuitDemi = div.querySelector(`#tarifNuitDemi_${i}`);
        nuitDemi.disabled = true; 
    }
    return true;
}

/**
 * Calcule les tarifs pour chaque passager en appliquant les abattements du transport partagé
 */
function afficherTarifNPassagers() {
    // Aligne d'abord les formulaires sur le nombre de passagers saisi
    if (!genererFormulairesPassagers()) return;

    const nbPassagers = lireNbPassagers();
    const resultsDiv = document.getElementById('resultsPartage');
    resultsDiv.innerHTML = '';

    // Récupération des taux d'abattement saisis dans les paramètres
    const abatt2pass = parseFloat(document.getElementById('abatt2pass').value);
    const abatt3pass = parseFloat(document.getElementById('abatt3pass').value);
    const abatt4pass = parseFloat(document.getElementById('abatt4pass').value);
    const textes = []; // détail de chaque passager, pour la copie et le partage
    let totalTAP = 0;
    
    // Boucle sur chaque formulaire de passager généré
    for (let i = 1; i <= nbPassagers; i++) {
        const passager = {
            distance: document.getElementById(`distance_${i}`).value,
            dureeAttente: document.getElementById(`dureeAttente_${i}`).value,
            tarifNuit: document.getElementById(`tarifNuit_${i}`).checked,
			tarifNuitDemi: document.getElementById(`tarifNuitDemi_${i}`).checked,
            aireMetro: document.getElementById(`aireMetro_${i}`).checked
        };

        let resultats = calculerTarif(passager);
        if (!resultats) {
            resultsDiv.insertAdjacentHTML('beforeend',
                `<div class="passenger-result"><h4>Passager ${i}</h4><div>Veuillez renseigner la distance ❗</div></div>`);
            continue;
        }

        let totalTaxi = resultats.totalTaxi;
        let totalCPAM = resultats.totalCPAM;

        // Logique d'abattement réglementaire selon le nombre TOTAL de personnes dans le véhicule
        let reduction = 0;
        if (nbPassagers === 2) reduction = abatt2pass;
        else if (nbPassagers === 3) reduction = abatt3pass;
        else if (nbPassagers >= 4) reduction = abatt4pass;
        
        // Application de la réduction sur le tarif CPAM
        if (reduction) {
            resultats.lignesCPAM.push([`Abattement ${nbPassagers} passagers −${nombre(reduction * 100)} %`, -totalCPAM * reduction]);
        }
        // Arrondi au centime : le total est ainsi la somme exacte des montants affichés
        totalCPAM = Math.round(totalCPAM * (1 - reduction) * 100) / 100;
        resultats.totalCPAM = totalCPAM;
        totalTAP += totalCPAM;
        textes.push(`Passager ${i} : ${resultats.textType}, ${nombre(Math.abs(parseFloat(passager.distance)))} km (dép. ${departement})\n${texteDetail(resultats)}`);

        // Création de la ligne de résultat pour le passager concerné
        const result = document.createElement('div');
        result.className = 'passenger-result';
        result.innerHTML = `
            <h4>Passager ${i}</h4>
            <div>🚖 Tarif estimé TAXI : ${euros(totalTaxi)}</div>
            <div>🚑 Tarif estimé TAP : ${euros(totalCPAM)}</div>
            ${htmlDetail(resultats)}
        `;
        resultsDiv.appendChild(result);
        
        // On définit le type de course (badge) selon les données du premier passager
        if(i === 1) majTypeAffichage(resultats.textType);
    }

    // Total et partage seulement si tous les passagers sont calculés
    if (textes.length === nbPassagers) {
        const total = `Total TAP des ${nbPassagers} passagers : ${euros(totalTAP)}`;
        if (nbPassagers > 1) {
            resultsDiv.insertAdjacentHTML('beforeend', `<div class="passenger-result"><strong>${total}</strong></div>`);
            textes.push(total);
        }
        ajouterBoutonsPartage(resultsDiv, textes.join('\n\n'));
    }
}

/* ==========================================================================
   UTILITAIRES ET AFFICHAGE
   ========================================================================== */

/**
 * Affiche une popup avec champ de recherche pour lister les villes en zone métropolitaine (ex: Nantes)
 */
function ouvrirListe() {
    const data = LISTE_AIRE_METRO.slice(); 

    // Création du fond sombre
    const overlay = document.createElement('div');
    overlay.className = 'popup-overlay';
    overlay.onclick = () => { overlay.remove(); popup.remove(); };
    document.body.appendChild(overlay);

    // Création de la boîte de dialogue
    const popup = document.createElement('div');
    popup.className = 'popup-liste';
    popup.innerHTML = `
        <div class="popup-close" onclick="this.parentElement.remove(); document.querySelector('.popup-overlay').remove();">✖</div>
        <div class="popup-title">Aires Métropolitaines</div>
        <input type="text" class="popup-search" placeholder="Rechercher...">
        <div class="popup-list">${data.map(item => `<div>${item}</div>`).join('')}</div>
    `;
    document.body.appendChild(popup);

    // Gestion de la recherche filtrée en temps réel
    const searchInput = popup.querySelector('.popup-search');
    const listDiv = popup.querySelector('.popup-list');

    searchInput.addEventListener('input', () => {
        const query = searchInput.value.toLowerCase();
        listDiv.innerHTML = data
            .filter(item => item.toLowerCase().includes(query))
            .map(item => `<div>${item}</div>`)
            .join('');
    });
}

/**
 * Met à jour dynamiquement le badge coloré indiquant si c'est une Consult ou une Hospit
 */
function majTypeAffichage(type) {
    const ongletActif = document.querySelector('.tab-content.active');
    if (!ongletActif) return;

    const bande = ongletActif.querySelector(".type-bande");
    if (!bande) return;

    // Reset initial
    bande.classList.remove("consultation", "hospitalisation");
    bande.textContent = "";
    bande.style.display = "none";

    // Affichage et coloration selon le mot-clé détecté
    if (type && type.trim() !== "") {
        bande.textContent = type;
        bande.style.display = "inline-flex";
        
        if (type.toLowerCase().includes("consult")) {
            bande.classList.add("consultation");
        } else if (type.toLowerCase().includes("hospit")) {
            bande.classList.add("hospitalisation");
        }
    }
}

/* ==========================================================================
   GESTION DU CHAMP DÉPARTEMENT
   ========================================================================== */

const CLE_DEPARTEMENT = 'tap_departement';

/**
 * Remplit la liste à partir de constantes.js et reprend le dernier département choisi
 */
function initialiserDepartements() {
    const liste = document.getElementById('deptInput');
    Object.keys(DEPARTEMENTS).sort().forEach(numero => {
        liste.add(new Option(`${numero} - ${DEPARTEMENTS[numero].nom}`, numero));
    });

    let choix = null;
    try {
        choix = localStorage.getItem(CLE_DEPARTEMENT);
    } catch (_) { /* stockage indisponible */ }
    choisirDepartement(Object.hasOwn(DEPARTEMENTS, choix) ? choix : DEPARTEMENT_PAR_DEFAUT);

    liste.addEventListener('change', () => {
        choisirDepartement(liste.value);
        try {
            localStorage.setItem(CLE_DEPARTEMENT, departement);
        } catch (_) { /* choix valable pour cette visite */ }
    });
}

/**
 * Charge les tarifs d'un département et adapte la page
 */
function choisirDepartement(numero) {
    departement = numero;
    const dep = DEPARTEMENTS[numero];
    document.getElementById('deptInput').value = numero;
    restaurerTarifs();

    document.querySelectorAll('.num-dep').forEach(el => { el.textContent = numero; });
    document.querySelectorAll('.bouton-cpts').forEach(el => { el.style.display = dep.carteCPTS ? '' : 'none'; });
    dessinerGraphiques();
    if (document.getElementById('tab_finess').classList.contains('active')) preparerAnnuaire();

    // Les résultats affichés correspondaient à l'ancien département
    document.getElementById('resultsPartage').innerHTML = '';
    document.getElementById('resultsContainer').innerHTML = '';
    document.querySelectorAll('.type-bande').forEach(el => {
        el.textContent = '';
        el.style.display = 'none';
        el.classList.remove('consultation', 'hospitalisation');
    });
}

function ouvrirCPTS() {
    window.open(DEPARTEMENTS[departement].carteCPTS, '_blank');
}

/* ==========================================================================
   GRAPHIQUES (calculés avec les tarifs affichés dans l'onglet Paramètres)
   ========================================================================== */

const DISTANCES_GRAPH = [6, 10, 20, 30, 49, 50, 80, 150, 300]; // en km

function dessinerGraphiques() {
    const series = [['hors-metro', false], ['metro', true]];
    const calculer = (dureeAttente) => DISTANCES_GRAPH.map(distance => ({
        distance,
        barres: series.map(([classe, aireMetro]) => {
            const { totalTaxi, totalCPAM } = calculerTarif({ distance, dureeAttente, aireMetro });
            return { classe, totalTaxi, totalCPAM, remise: 100 - totalCPAM / totalTaxi * 100 };
        })
    }));
    const graphiques = [['graphHospit', calculer(0)], ['graphConsult', calculer(60)]];

    // Même échelle pour les deux graphiques, pour pouvoir les comparer
    const toutes = graphiques.flatMap(([, lignes]) => lignes.flatMap(l => l.barres.map(b => b.remise)));
    const maximum = Math.max(10, ...toutes);

    graphiques.forEach(([id, lignes]) => {
        document.getElementById(id).innerHTML = lignes.map(({ distance, barres }) => `
            <div class="graph-ligne">
                <span class="graph-km">${distance} km</span>
                <div class="graph-barres">${barres.map(htmlBarre).join('')}</div>
            </div>`).join('');
    });

    function htmlBarre({ classe, totalTaxi, totalCPAM, remise }) {
        const positive = remise >= 0.05;
        const texte = positive
            ? remise.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' %'
            : 'pas de remise';
        // 72 % de la largeur au plus : le reste est réservé à la valeur
        return `
            <div class="graph-barre" title="Taxi ${euros(totalTaxi)}, TAP ${euros(totalCPAM)}">
                <i class="${classe}" style="width:${positive ? remise / maximum * 72 : 0}%"></i>
                <span class="${positive ? '' : 'sans-remise'}">${texte}</span>
            </div>`;
    }
}

/* ==========================================================================
   CARBURANT (LOGIQUE API)
   ========================================================================== */
   
   // Liste des carburants gérés par le jeu de données, avec leur libellé d'affichage
const CARBURANTS = [
    { champ: 'gazole', nom: 'Gazole' },
    { champ: 'sp95',   nom: 'SP95' },
    { champ: 'sp98',   nom: 'SP98' },
    { champ: 'e10',    nom: 'E10' },
    { champ: 'e85',    nom: 'E85' },
    { champ: 'gplc',   nom: 'GPLc' }
];

/**
 * Extrait la liste des carburants disponibles pour une station, au nouveau format "colonnes"
 * Renvoie un tableau [{ nom, valeur }] compatible avec le reste de l'affichage
 */
function extrairePrixCarburants(station) {
    return CARBURANTS
        .map(c => ({ nom: c.nom, valeur: station[`${c.champ}_prix`] }))
        .filter(p => p.valeur !== undefined && p.valeur !== null && p.valeur !== '');
}

function obtenirPrixGazole(station) {
    const valeur = station.gazole_prix;
    return (valeur !== undefined && valeur !== null && valeur !== '')
        ? parseFloat(valeur)
        : Infinity;
}

async function chercherCarburant() {
    const cp = document.getElementById('cpCarbu').value;
    const loader = document.getElementById('loaderCarbu');
    const container = document.getElementById('resultsCarbu');

    if (!/^\d{5}$/.test(cp)) {
        alert("Veuillez entrer un code postal à 5 chiffres");
        return;
    }

    loader.style.display = "block";
    container.innerHTML = "";

    // Petit utilitaire : fetch avec timeout + retry sur erreurs transitoires (429/500/502/503/504)
    async function fetchAvecRetry(url, { tentatives = 3, timeoutMs = 7000 } = {}) {
        for (let i = 0; i < tentatives; i++) {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), timeoutMs);
            try {
                const res = await fetch(url, { signal: controller.signal });
                clearTimeout(timer);
                if (res.status === 429 || res.status >= 500) {
                    // Erreur transitoire : on retente après un délai croissant
                    if (i < tentatives - 1) {
                        await new Promise(r => setTimeout(r, 600 * (i + 1)));
                        continue;
                    }
                }
                return res; // succès, ou échec définitif (4xx autre que 429) qu'on laisse gérer à l'appelant
            } catch (e) {
                clearTimeout(timer);
                if (i === tentatives - 1) throw e; // timeout ou erreur réseau, dernière tentative : on relance
                await new Promise(r => setTimeout(r, 600 * (i + 1)));
            }
        }
    }

    try {
        // 1. Géocodage du CP
        const gpsRes = await fetchAvecRetry(
            `https://data.geopf.fr/geocodage/search/?q=${cp}&postcode=${cp}&limit=1`
        );
        if (!gpsRes.ok) throw new Error(`Géocodage IGN: HTTP ${gpsRes.status}`);
        const gpsData = await gpsRes.json();

        if (!gpsData.features || gpsData.features.length === 0) {
            throw new Error("Localisation introuvable");
        }

        const [lon, lat] = gpsData.features[0].geometry.coordinates;

        // 2. Recherche des stations - apostrophes explicitement encodées (%27) par précaution
        const where = `within_distance(geom,%20geom%27POINT(${lon}%20${lat})%27,%2010km)`;
        const url = `https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records?where=${where}&limit=50`;

        const response = await fetchAvecRetry(url);

        if (!response.ok) {
            const corps = await response.text().catch(() => "");
            console.error(`Carburants: HTTP ${response.status}`, corps.slice(0, 300));
            throw new Error(`Service carburants indisponible (HTTP ${response.status})`);
        }

        const data = await response.json();

        if (!data.results || !Array.isArray(data.results) || data.results.length === 0) {
            container.innerHTML = "<p style='text-align:center; padding:20px; color:#666;'>Aucune station trouvée dans un rayon de 10km.</p>";
            return;
        }

        // Mise en cache pour un éventuel repli si l'API retombe en panne juste après
        try {
            localStorage.setItem(`carbu_cache_${cp}`, JSON.stringify({ at: Date.now(), results: data.results }));
        } catch (_) { /* quota localStorage dépassé, tant pis */ }

        afficherResultatsStations(data.results);

    } catch (error) {
        console.error("Détail technique de l'erreur:", error);

        // Repli : si on a un résultat récent en cache pour ce CP, on l'affiche avec un avertissement
        try {
            const cache = JSON.parse(localStorage.getItem(`carbu_cache_${cp}`) || "null");
            if (cache && Date.now() - cache.at < 2 * 60 * 60 * 1000) { // moins de 2h
                container.innerHTML = `<p style="text-align:center; padding:8px; color:#a66; font-size:0.85em;">⚠️ Service indisponible, affichage des derniers prix connus (${new Date(cache.at).toLocaleTimeString('fr-FR')})</p>`;
                afficherResultatsStations(cache.results);
                return;
            }
        } catch (_) { /* pas de cache exploitable */ }

        container.innerHTML = `
            <div style="text-align:center; padding:20px; color:#666;">
                <p>⚠️ <strong>Service momentanément indisponible</strong></p>
                <p style="font-size:0.85em;">Impossible de récupérer les prix pour le moment.<br>Réessayez ultérieurement.</p>
            </div>`;
    } finally {
        loader.style.display = "none";
    }
}

/**
 * Ouvre une popup contenant une carte interactive centrée sur le code postal
 */
function ouvrirCarteCarbu() {
    const cp = document.getElementById('cpCarbu').value;
    
    if (!cp || cp.length !== 5) {
        alert("Veuillez entrer un code postal à 5 chiffres pour centrer la carte.");
        return;
    }
    
    // Style de l'overlay de fond
    const overlay = document.createElement('div');
    overlay.style.cssText = `
        position: fixed; top: 0; left: 0; width: 100%; height: 100%;
        background: rgba(0,0,0,0.8); z-index: 1000; display: flex;
        justify-content: center; align-items: center; padding: 10px;
    `;
    
    // Boîte contenant l'iframe
    const popup = document.createElement('div');
    popup.style.cssText = `
        position: relative; width: 100%; max-width: 900px; height: 85%;
        background: white; border-radius: 12px; overflow: hidden;
        box-shadow: 0 10px 25px rgba(0,0,0,0.5);
    `;

    // Bouton de fermeture
    const closeBtn = document.createElement('button');
    closeBtn.innerHTML = "✖ Fermer";
    closeBtn.style.cssText = `
        position: absolute; top: 10px; right: 10px; z-index: 1001;
        padding: 10px 20px; background: #e74c3c; color: white;
        border: none; border-radius: 5px; cursor: pointer; font-weight: bold;
    `;
    
    const iframe = document.createElement('iframe');
    
    // Construction de l'URL pour embarquer la carte officielle de l'économie
    const baseUrl = "https://data.economie.gouv.fr/explore/embed/dataset/prix-des-carburants-en-france-flux-instantane-v2/map/";
    const params = `?q=${cp}&refine.cp=${cp}&basemap=6827db&static=false&datasetcard=false&scrollWheelZoom=true`;
    
    iframe.src = baseUrl + params;
    iframe.style.width = "100%";
    iframe.style.height = "100%";
    iframe.style.border = "none";

    popup.appendChild(closeBtn);
    popup.appendChild(iframe);
    overlay.appendChild(popup);
    document.body.appendChild(overlay);

    // Fermeture de la popup au clic sur le bouton ou sur le fond
    closeBtn.onclick = () => overlay.remove();
    overlay.onclick = (e) => { if(e.target === overlay) overlay.remove(); };
}

/**
 * Lance la recherche en utilisant la position GPS réelle de l'utilisateur
 */
function geolocaliserEtChercher() {
    const loader = document.getElementById('loaderCarbu');
    const container = document.getElementById('resultsCarbu');

    if (!navigator.geolocation) {
        alert("La géolocalisation n'est pas supportée par votre navigateur.");
        return;
    }

    loader.style.display = "block";
    container.innerHTML = "Autorisez l'accès à votre position...";

    navigator.geolocation.getCurrentPosition(
        async (position) => {
            const lat = position.coords.latitude;
            const lon = position.coords.longitude;
            
            document.getElementById('cpCarbu').value = ""; // Vide le CP pour clarifier l'interface
            await chercherCarburantParCoordonnees(lat, lon);
        },
        (error) => {
            loader.style.display = "none";
            container.innerHTML = "";
            alert("Erreur de géolocalisation : " + error.message);
        }
    );
}

/**
 * Recherche les prix directement par coordonnées GPS (sans passer par le CP)
 */
async function chercherCarburantParCoordonnees(lat, lon) {
    const container = document.getElementById('resultsCarbu');
    const loader = document.getElementById('loaderCarbu');

    loader.style.display = "block";
    container.innerHTML = "";

    try {
        const url = `https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records?where=within_distance(geom%2C%20geom'POINT(${lon}%20${lat})'%2C%2010km)&limit=50`;

        const response = await fetch(url);
        const data = await response.json();
        loader.style.display = "none";

        if (!data.results || data.results.length === 0) {
            container.innerHTML = "<p style='text-align:center;'>Aucune station dans un rayon de 10km autour de vous.</p>";
            return;
        }

        afficherResultatsStations(data.results);
        
    } catch (error) {
        loader.style.display = "none";
        container.innerHTML = `<p style='color:red; text-align:center;'>Erreur : ${error.message}</p>`;
    }
}

/**
 * Logique d'affichage des stations : tri par prix du gazole et génération du HTML
 */
function afficherResultatsStations(results) {
    const container = document.getElementById('resultsCarbu');
    container.innerHTML = "";

    // TRI : on place les stations les moins chères (Gazole) en haut de liste
    const stationsTriees = results.sort((a, b) => obtenirPrixGazole(a) - obtenirPrixGazole(b));

    stationsTriees.forEach((station, index) => {
        const adresse = station.adresse || "Adresse non renseignée";
        const ville = (station.ville || "Ville inconnue").toUpperCase();
        const urlMaps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(adresse + ' ' + ville)}`;

        const badgeMoinsCher = (index === 0)
            ? `<div style="background: #FFD700; color: #000; font-size: 0.7em; font-weight: bold; padding: 2px 8px; border-radius: 10px; margin-bottom: 8px; display: inline-block; border: 1px solid #b8860b;">🏆 LE MOINS CHER (10km)</div>`
            : "";

        let htmlStation = `
            <div style="background: #fff; border: ${index === 0 ? '2px solid #FFD700' : '1px solid #ddd'}; padding: 12px; border-radius: 8px; margin-bottom: 12px; text-align: left; box-shadow: 0 2px 4px rgba(0,0,0,0.05); position: relative;">
                ${badgeMoinsCher}
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 5px;">
                    <strong style="color: #2c3e50; font-size: 1.1em;">📍 ${ville}</strong>
                    <a href="${urlMaps}" target="_blank" style="text-decoration: none; background-color: #4285F4; color: white; padding: 6px 12px; border-radius: 4px; font-size: 0.8em; font-weight: bold;">🗺️ Maps</a>
                </div>
                <div style="color: #333; font-weight: 500; font-size: 0.9em; margin-bottom: 10px;">${adresse}</div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
        `;

        // Nouveau format : champs plats {carburant}_prix, plus de liste à parcourir
        const prixCarburants = extrairePrixCarburants(station);
        prixCarburants.forEach(p => {
            const valeur = parseFloat(p.valeur).toFixed(3);
            const estGazole = p.nom === "Gazole";
            htmlStation += `
                <div style="background: ${estGazole ? '#fff9f9' : '#fdfdfd'}; padding: 6px; border-radius: 4px; border-left: 3px solid #8B0000; border-bottom: 1px solid #eee;">
                    <span style="font-size: 0.7em; font-weight: bold; display: block; color: #7f8c8d; text-transform: uppercase;">${p.nom}</span>
                    <span style="color: #8B0000; font-weight: bold; font-size: 1.1em;">${valeur}€</span>
                </div>`;
        });

        if (prixCarburants.length === 0) {
            htmlStation += `<div style="grid-column: 1 / -1; color:#999; font-size:0.85em;">Aucun prix disponible pour cette station</div>`;
        }

        htmlStation += `</div></div>`;
        container.innerHTML += htmlStation;
    });
}

/*async function incrementerCompteur() {
    const badge = document.querySelector('#compteur');
    if (!badge) return;

    // On utilise ton identifiant unique sur l'API publique v1
    // Namespace: ton équipe / Key: ton compteur
    const namespace = "taxiniorts-team-3245";
    const key = "first-counter-3245";

    try {
        // La version v1 ne demande pas de clé Bearer et incrémente via /up
        const response = await fetch(`https://api.counterapi.dev/v1/${namespace}/${key}/up`);
        
        if (response.ok) {
            const data = await response.json();
            // Dans la v1, le résultat est dans data.count
            badge.textContent = data.count.toString().padStart(4, '0');
        } else {
            console.error("Réponse API non OK");
            badge.textContent = "----";
        }
    } catch (error) {
        // En local ou erreur réseau
        badge.textContent = "----";
        console.log("Note : Le compteur s'activera une fois en ligne sur GitHub.");
    }
}*/


// Appelle la fonction au chargement du DOM
//window.addEventListener('DOMContentLoaded', incrementerCompteur);


/* ==========================================================================
   INTERACTIVITÉ FORMULAIRE
   ========================================================================== */

const inputAttente = document.getElementById('dureeAttente');
const checkNuitDemi = document.getElementById('tarifNuitDemi');

/**
 * Grise ou active la checkbox "1/2 Nuit" selon la présence d'une attente
 */
function gererEtatNuitDemi() {
    const valeurAttente = parseFloat(inputAttente.value) || 0;
    
    if (valeurAttente <= 0) {
        checkNuitDemi.disabled = true;
        checkNuitDemi.checked = false; // On décoche par sécurité

    } else {
        checkNuitDemi.disabled = false;

    }
}

// Pour les passagers dynamiques (Transport Partagé)
document.getElementById('passengersContainer').addEventListener('input', (e) => {
    if (e.target.id.startsWith('dureeAttente_') || e.target.id.startsWith('tarifNuit_')) {
        const index = e.target.id.split('_')[1];
        const attente = document.getElementById(`dureeAttente_${index}`);
        const nuitDemi = document.getElementById(`tarifNuitDemi_${index}`);
        const nuitTotale = document.getElementById(`tarifNuit_${index}`);

        if (nuitDemi) {
            const estInactif = (parseFloat(attente.value) || 0) <= 0 || nuitTotale.checked;
            nuitDemi.disabled = estInactif;
            if (estInactif) nuitDemi.checked = false;
        }
    }
});


// Écoute les changements de saisie sur le champ attente
inputAttente.addEventListener('input', gererEtatNuitDemi);

// Exécute la fonction au chargement pour l'état initial
window.addEventListener('DOMContentLoaded', gererEtatNuitDemi);


/* ==========================================================================
   PARTAGE DE L'APPLICATION
   ========================================================================== */

const ADRESSE_SITE = 'https://taxiniort.github.io/tap/';

document.getElementById('boutonPartagerApp').addEventListener('click', async () => {
    const message = document.getElementById('messagePartage');

    // Menu de partage du téléphone (SMS, WhatsApp, mail...)
    if (navigator.share) {
        try {
            await navigator.share({
                title: 'TAPimètre',
                text: 'TAPimètre, pour comparer le tarif taxi et le tarif TAP :',
                url: ADRESSE_SITE
            });
            return;
        } catch (erreur) {
            if (erreur.name === 'AbortError') return; // partage annulé
        }
    }

    // Sinon (souvent sur ordinateur) : copie du lien
    message.textContent = await copierTexte(ADRESSE_SITE) ? 'Lien du site copié ✓' : ADRESSE_SITE;
    setTimeout(() => { message.textContent = ''; }, 3000);
});


/* ==========================================================================
   MODE D'EMPLOI
   ========================================================================== */

const fenetreAide = document.getElementById('aide');
document.getElementById('boutonAide').addEventListener('click', () => {
    fenetreAide.querySelectorAll('details').forEach(d => { d.open = false; });
    fenetreAide.showModal();
});
document.getElementById('fermerAide').addEventListener('click', () => fenetreAide.close());
fenetreAide.addEventListener('click', (e) => {
    if (e.target === fenetreAide) fenetreAide.close(); // appui en dehors de la fenêtre
});


/* ==========================================================================
   RECHERCHE DE FINESS (Annuaire Santé, publié sur data.gouv.fr)
   ========================================================================== */

const URL_ANNUAIRE = 'https://tabular-api.data.gouv.fr/api/resources/fffda7e9-0ea2-4c35-bba0-4496f3af935d/data/csv/';
const COLONNES_ANNUAIRE = ["Nom d'exercice", "Prénom d'exercice", 'Libellé savoir-faire', 'Numéro FINESS site',
    'Raison sociale site', 'Numéro Voie (coord. structure)', 'Libellé type de voie (coord. structure)',
    'Libellé Voie (coord. structure)', 'Code postal (coord. structure)', 'Libellé commune (coord. structure)'];
const CACHE_ANNUAIRE = 'annuaire-finess-1';
const VALIDITE_ANNUAIRE = 7 * 24 * 3600 * 1000; // liste rechargée au bout de 7 jours
const MAX_FINESS = 30;

let annuaire = null;           // { dep, fiches } du département affiché
let annuaireEnCours = null;    // numéro du département en cours de chargement

// Minuscules, sans accents ni ponctuation
function simplifier(texte) {
    return texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// Lit un CSV (virgules, guillemets) et renvoie un tableau de lignes
function lireCSV(texte) {
    const lignes = [];
    let ligne = [], champ = '', guillemets = false;
    for (let i = 0; i < texte.length; i++) {
        const c = texte[i];
        if (guillemets) {
            if (c !== '"') champ += c;
            else if (texte[i + 1] === '"') { champ += '"'; i++; }
            else guillemets = false;
        } else if (c === '"') guillemets = true;
        else if (c === ',') { ligne.push(champ); champ = ''; }
        else if (c === '\n') { ligne.push(champ); lignes.push(ligne); ligne = []; champ = ''; }
        else if (c !== '\r') champ += c;
    }
    if (champ || ligne.length) { ligne.push(champ); lignes.push(ligne); }
    return lignes;
}

/**
 * Transforme les lignes de l'annuaire en fiches { nom, info, lieu, finess, adresse } sans doublon :
 * une par établissement ayant un FINESS, une par médecin et par lieu d'exercice
 */
function creerFiches(csv) {
    const [entete, ...lignes] = lireCSV(csv.replace(/^\uFEFF/, ''));
    const index = COLONNES_ANNUAIRE.map(nom => (entete || []).indexOf(nom));
    if (index.includes(-1)) throw new Error("Colonnes de l'annuaire modifiées");

    const etablissements = new Map();
    const medecins = new Map();
    for (const ligne of lignes) {
        const [nom, prenom, specialite, finess, structure, num, typeVoie, voie, cp, commune] =
            index.map(i => (ligne[i] || '').trim());
        const adresse = [[num, typeVoie, voie].filter(Boolean).join(' '), `${cp} ${commune}`.trim()]
            .filter(Boolean).join(', ');

        if (finess && !etablissements.has(finess)) {
            etablissements.set(finess, { nom: structure || 'Établissement sans nom', info: '', lieu: '', finess, adresse });
        }
        const cle = [nom, prenom, finess, structure, adresse].join('|');
        const fiche = medecins.get(cle);
        if (!fiche) {
            medecins.set(cle, { nom: `Dr ${nom} ${prenom}`, info: specialite, lieu: structure, finess, adresse });
        } else if (specialite && !fiche.info.split(', ').includes(specialite)) {
            fiche.info += (fiche.info && ', ') + specialite;
        }
    }
    const parNom = (a, b) => a.nom.localeCompare(b.nom, 'fr');
    const fiches = [...[...etablissements.values()].sort(parNom), ...[...medecins.values()].sort(parNom)];
    fiches.forEach(f => { f.cle = ' ' + simplifier([f.nom, f.lieu, f.finess, f.adresse].join(' ')); });
    return fiches;
}

/**
 * Télécharge les médecins d'un département, ou reprend la copie gardée sur l'appareil
 */
async function telechargerAnnuaire(dep) {
    const adresse = `${URL_ANNUAIRE}?` + [
        ['Code profession__exact', '10'], // 10 = médecin
        ['Code postal (coord. structure)__greater', dep],
        ['Code postal (coord. structure)__strictly_less', String(Number(dep) + 1).padStart(2, '0')],
        ['columns', COLONNES_ANNUAIRE.join(',')]
    ].map(([cle, valeur]) => `${encodeURIComponent(cle)}=${encodeURIComponent(valeur)}`).join('&');

    let cache = null, copie = null;
    try {
        cache = await caches.open(CACHE_ANNUAIRE);
        copie = await cache.match(adresse);
    } catch (_) { /* pas de copie possible (navigation privée) */ }
    if (copie && Date.now() - Number(copie.headers.get('X-Date')) < VALIDITE_ANNUAIRE) return creerFiches(await copie.text());

    try {
        const reponse = await fetch(adresse, { signal: AbortSignal.timeout?.(60000) });
        if (!reponse.ok) throw new Error(`Erreur ${reponse.status}`);
        const csv = await reponse.text();
        const fiches = creerFiches(csv);
        if (!fiches.length) throw new Error('Annuaire vide');
        try {
            await cache?.put(adresse, new Response(csv, { headers: { 'X-Date': String(Date.now()) } }));
        } catch (_) { /* plus de place : la liste reste valable pour cette visite */ }
        return fiches;
    } catch (erreur) {
        if (copie) return creerFiches(await copie.text()); // sans réseau : ancienne copie
        throw erreur;
    }
}

/**
 * Charge si besoin l'annuaire du département choisi, puis affiche la recherche
 */
async function preparerAnnuaire() {
    const dep = departement;
    if (annuaire?.dep === dep || annuaireEnCours === dep) return chercherFiness();
    annuaireEnCours = dep;
    chercherFiness();
    let echec = false;
    try {
        const fiches = await telechargerAnnuaire(dep);
        if (dep === departement) annuaire = { dep, fiches };
    } catch (erreur) {
        console.warn('Annuaire indisponible', erreur);
        echec = true;
    }
    if (annuaireEnCours === dep) annuaireEnCours = null;
    if (dep === departement) chercherFiness(echec);
}

function chercherFiness(echec = false) {
    const message = document.getElementById('messageFiness');
    const zone = document.getElementById('resultatsFiness');
    zone.textContent = '';
    if (annuaire?.dep !== departement) {
        message.textContent = echec ? 'Annuaire indisponible. ' : 'Chargement de l\'annuaire...';
        if (echec) {
            const bouton = document.createElement('button');
            bouton.type = 'button';
            bouton.className = 'pale';
            bouton.textContent = 'Réessayer';
            bouton.onclick = preparerAnnuaire;
            zone.appendChild(bouton);
        }
        return;
    }

    const saisie = simplifier(document.getElementById('rechercheFiness').value);
    if (saisie.length < 2) {
        message.textContent = '';
        return;
    }
    // Chaque mot saisi doit être le début d'un mot de la fiche ; les noms passent avant les adresses
    const mots = saisie.split(' ').filter(m => !['dr', 'docteur', 'de', 'du', 'des', 'la', 'le', 'les', 'l', 'd'].includes(m));
    if (!mots.length) mots.push(saisie);
    const contient = (texte) => mots.every(mot => texte.includes(' ' + mot));
    const trouves = annuaire.fiches.filter(f => contient(f.cle));
    const parNom = trouves.filter(f => contient(' ' + simplifier(f.nom)));
    const fiches = [...parNom, ...trouves.filter(f => !parNom.includes(f))];

    message.textContent = !fiches.length ? 'Aucun résultat dans ce département.'
        : fiches.length > MAX_FINESS ? `${fiches.length} résultats, les ${MAX_FINESS} premiers sont affichés : précisez.` : '';
    fiches.slice(0, MAX_FINESS).forEach(f => zone.appendChild(creerCarteFiness(f)));
}

function creerCarteFiness(fiche) {
    const carte = document.createElement('div');
    carte.className = 'carte-finess';
    const ajouter = (classe, texte) => {
        if (!texte) return;
        const p = document.createElement('p');
        p.className = classe;
        p.textContent = texte;
        carte.appendChild(p);
    };
    ajouter('finess-nom', fiche.nom);
    ajouter('finess-info', fiche.info);
    if (fiche.finess) {
        const bouton = document.createElement('button');
        bouton.type = 'button';
        bouton.className = 'finess-numero';
        bouton.title = 'Copier le FINESS';
        const libelle = `FINESS ${fiche.finess}`;
        bouton.textContent = libelle;
        bouton.onclick = async () => {
            bouton.textContent = await copierTexte(fiche.finess) ? 'Copié ✓' : libelle;
            setTimeout(() => { bouton.textContent = libelle; }, 1500);
        };
        carte.appendChild(bouton);
    } else {
        ajouter('finess-absent', 'Pas de FINESS dans l\'annuaire');
    }
    ajouter('finess-lieu', fiche.lieu);
    ajouter('finess-adresse', fiche.adresse);
    return carte;
}

document.getElementById('rechercheFiness').addEventListener('input', () => chercherFiness());
document.getElementById('rechercheFiness').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } // ferme le clavier du téléphone
});


/* ==========================================================================
   INSTALLATION SUR LE TÉLÉPHONE ET MODE HORS CONNEXION
   ========================================================================== */

// sw.js garde une copie du site sur l'appareil, pour calculer sans réseau
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js').catch(e => console.warn('Mode hors connexion indisponible', e));
    });
}

const boutonInstaller = document.getElementById('boutonInstaller');
const dejaInstalle = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const estIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPad récent
let invitationInstallation = null;

// Android et ordinateur : le navigateur signale que le site peut être installé
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    invitationInstallation = e;
    boutonInstaller.hidden = false;
});
window.addEventListener('appinstalled', () => { boutonInstaller.hidden = true; });

// iPhone et iPad : pas d'installation automatique, on explique la marche à suivre
if (estIOS && !dejaInstalle) boutonInstaller.hidden = false;

boutonInstaller.addEventListener('click', async () => {
    if (invitationInstallation) {
        invitationInstallation.prompt();
        await invitationInstallation.userChoice;
        invitationInstallation = null;
        boutonInstaller.hidden = true;
    } else {
        alert("Pour installer l'application :\n\n1. Touchez le bouton Partager de votre navigateur.\n2. Choisissez « Sur l'écran d'accueil ».\n3. Touchez « Ajouter ».");
    }
});
