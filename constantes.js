/* ==========================================================================
   TARIFS

   Pour ajouter un département :
     1. Recopiez un bloc de DEPARTEMENTS, accolades et virgule finale comprises.
     2. Changez le numéro, le nom et les tarifs.
     3. Enregistrez : il apparaît tout seul dans la liste du site.

   Écrivez les décimales avec un point : 1.13 et non 1,13.
   ========================================================================== */

// Tarifs TAP identiques partout en France (convention du 01/11/2025)
const TAP_NATIONAL = {
    priseChargeCPAM: 13,    // forfait, 4 premiers km inclus
    suppAireMetro: 15,
    majoMoins50: 1.25,      // hospitalisation, moins de 50 km
    majo50etPlus: 1.50,     // hospitalisation, 50 km et plus
    abatt2pass: 0.23,
    abatt3pass: 0.35,
    abatt4pass: 0.37
};

const DEPARTEMENTS = {
    '16': {
        nom: 'Charente',
        tarifKmCPAM: 1.12,
        priseChargeTAXI: 3.25,      // arrêté préfectoral 16-2026-01-26-00001 du 26/01/2026
        tarifA: 1.15,
        tarifB: 1.62,
        tarifC: 2.30,
        tarifD: 3.24,
        heureAttente: 22.44,
        heureAttenteNuit: 22.44,
        nuitTaxi: '19 h à 7 h'
    },
    '17': {
        nom: 'Charente-Maritime',
        tarifKmCPAM: 1.10,          // tarif TAP du km (annexe 2 de la convention)
        priseChargeTAXI: 2.70,      // arrêté préfectoral 2026-01-DDPP/CCRF du 12/01/2026
        tarifA: 1.14,
        tarifB: 1.61,
        tarifC: 2.28,
        tarifD: 3.22,
        heureAttente: 28.14,
        heureAttenteNuit: 33.66,
        nuitTaxi: '19 h à 7 h'      // facultatif : rappel affiché sous « Tarif nuit »
    },
    '33': {
        nom: 'Gironde',
        tarifKmCPAM: 1.07,
        priseChargeTAXI: 2.83,      // arrêté préfectoral DDPP/PEC-CCRF/2026-0035 du 27/01/2026
        tarifA: 1.08,
        tarifB: 1.62,
        tarifC: 2.16,
        tarifD: 3.24,
        heureAttente: 41.84,
        heureAttenteNuit: 41.84,
        nuitTaxi: '19 h à 7 h'
    },
    '79': {
        nom: 'Deux-Sèvres',
        tarifKmCPAM: 1.08,
        priseChargeTAXI: 2.70,
        tarifA: 1.13,
        tarifB: 1.66,
        tarifC: 2.26,
        tarifD: 3.32,
        heureAttente: 30.50,
        heureAttenteNuit: 30.50,
        nuitTaxi: '19 h à 7 h',
        carteCPTS: 'CPTS79.pdf'     // facultatif : sans carte, le bouton CPTS est masqué
    },
    '85': {
        nom: 'Vendée',
        tarifKmCPAM: 1.07,
        priseChargeTAXI: 2.96,      // arrêté préfectoral DDPP-26-0033 du 11/02/2026
        tarifA: 1.10,
        tarifB: 1.65,
        tarifC: 2.20,
        tarifD: 3.30,
        heureAttente: 29.64,
        heureAttenteNuit: 29.64,
        nuitTaxi: '19 h à 7 h'
    },
    '86': {
        nom: 'Vienne',
        tarifKmCPAM: 1.11,
        priseChargeTAXI: 2.90,      // arrêté préfectoral 2026-DCL-BER-020 du 23/01/2026
        tarifA: 1.13,
        tarifB: 1.62,
        tarifC: 2.26,
        tarifD: 3.24,
        heureAttente: 26.70,
        heureAttenteNuit: 36.10,
        nuitTaxi: '19 h à 7 h'
    }
};

// Département affiché à la première visite
const DEPARTEMENT_PAR_DEFAUT = '79';

const LISTE_AIRE_METRO = [
    /* --- GRANDES AGGLOMÉRATIONS --- */
    "PARIS (75)",
    "Dép. des Hauts-de-Seine (92)",
    "Dép. de la Seine-Saint-Denis (93)",
    "Dép. du Val-de-Marne (94)",
    "MARSEILLE",
    "LYON",
    "NANTES",
    "BORDEAUX",
    "LILLE",
    "TOULOUSE",
    "NICE",
    "STRASBOURG",
    "MONTPELLIER",
    "RENNES",
    "GRENOBLE",

    /* --- ÉTABLISSEMENTS NANTES (44) --- */
    "44 - CHU NANTES Site LAENNEC (Saint-Herblain)",
    "44 - Clinique Santé Atlantique (Saint-Herblain)",
    "44 - Hôpital Privé du Confluent (Rezé)",
    "44 - Centre d’hémodialyse – Confluent (Rezé)",
    "44 - CHU NANTES ICO Site Gauducheau (St Herblain)",
    "44 - Echo - Dialyse (St Herblain)",
    "44 - CRF Tourmaline (St Herblain)",
    "44 - GHT Maubreuil (St Herblain)",

    /* --- ÉTABLISSEMENTS BORDEAUX (33) --- */
    "33 - NOUVELLE CLINIQUE BORDEAUX TONDU (Floirac)",
    "33 - POLYCLINIQUE JEAN VILLAR (Bruges)",
    "33 - CLINIQUE MUTUALISTE DE PESSAC",
    "33 - POLYCLINIQUE BORDEAUX RIVE DROITE (Lormont)",
    "33 - CRF LA TOUR DE GASSIES (Bruges)",
    "33 - HOPITAL SUBURBAIN DU BOUSCAT",
    "33 - ANTENNE AUTODIALYSE AURAD (Le Haillan)",
	"33 - Maison de Santé Protestante 33522 Talence",
	
    /* --- ÉTABLISSEMENTS RENNES (35) --- */
    "35 - Clinique privée Sévigné (Cesson Sévigné)",
    "35 - Centre hospitalier Privé (St Grégoire)",
    "35 - Établissement UGECAM du pôle gériatrique rennais",
    "35 - Centre de dialyse AUB Santé (Montgermont)",

    /* --- ÉTABLISSEMENTS MONTPELLIER (34) --- */
    "34 - Clinique St Jean Sud de France (St Jean de Vedas)",
    "34 - Clinique du Parc (Castelnau le Lez)",
	"34 - Nephrocare CL Parc Castelnau Newco 1 34057 Castelnau le Lez",
	"34 - Aider Sante UAD St Jean sud de France 34270 St Jean de Vedas",
	"34 - Aider Sante UAD Grabels Cordier 1 34116 Grabels",

    /* --- ÉTABLISSEMENTS TOULOUSE (31) --- */
    "31 - Clinique Croix du sud et SSR attaché (Quint Fonsegrives)",
    "31 - Clinique de l’Union (St Jean)",
    "31 - SSR attaché à la clinique de l'Union (St Jean)",
	"31 - CL NEPHRO EXUPERY UDM UNION ST JEAN 31488 St Jean",
	"31 - CL NEPHRO EXUPERY UAD UDM QUINT FONSEG 31445 QUINT FONSEGRIVES",
	
    /* --- ÉTABLISSEMENTS GRENOBLE (38) --- */
    "38 - CHU La Tronche",
    "38 - CHU Echirolles",
    "38 - AGDUC La Tronche",

    /* --- ÉTABLISSEMENTS LYON (69) --- */
    "69 - INFIRMERIE PROTESTANTE (Caluire et Cuire)",
    "69 - HOPITAL DES CHARPENNES - HCL (Villeurbanne)",
    "69 - HOPITAL LOUIS PRADEL - HCL (Bron)",
    "69 - HOPITAL PIERRE WERTHEIMER - HCL (Bron)",
    "69 - MEDIPOLE HOPITAL PRIVE (Villeurbanne)",
    "69 - MEDIPOLE HOPITAL MUTUALISTE (Villeurbanne)",
    "69 - HOPITAL FEMME MERE ENFANT - HCL (Bron)",
    "69 - LE VINATIER PSY UNIV LYON METROPOLE (Bron)",
    "69 - CLINIQUE DU VAL D'OUEST VENDOME (Ecully)",
    "69 - CLINIQUE MEDICO-CHIRURGICALE CHARCOT (Ste Foy les Lyon)",

    /* --- ÉTABLISSEMENTS LILLE (59) --- */
    "59 - SANTELYS SITE CHU LILLE (Loos)",
    "59 - SSR PEDIATRIQUE MARC SAUTELET (Villeneuve d'Ascq)",
    "59 - UNITE DE DIALYSE DE LOOS",
    "59 - UNITE DE DIALYSE DE FACHES-THUMESNIL",
    "59 - SANTELYS UNITE DE DIALYSE LAMBERSART",
    "59 - UNITE DE DIALYSE DE MONS EN BAROEUL",

    /* --- ÉTABLISSEMENTS STRASBOURG (67) --- */
    "67 - Centre Médico-Chirurgical Obstétrique (Schiltigheim)",
    "67 - UGECAM Alsace (Illkirch)",
    "67 - Clinique du Ried (Schiltigheim)",
	
	/* --- ÉTABLISSEMENTS ST LAURENT DU VAR (06) --- */
	"06 - Centre D'HEMODIALYSE INST ARNAULT TZANCK 06123 Saint Laurent du Var",
	"06 - Centre CARDIO MEDICO CHIRURGICAL TZANCK 06123 Saint Laurent du Var",
	"06 - INSTITUT ARNAULT TZANCK 06123 Saint Laurent du Var"
];