/**
 * KEEPCOOL WORLD TOUR — pont.js
 * Les pages ont été écrites pour Google Apps Script (google.script.run). Ce
 * fichier leur fournit le même « google.script.run », mais qui parle à
 * Supabase : les pages elles-mêmes n'ont presque pas changé.
 *
 *   envoyerParticipation(recu)  → fonction Edge « worldtour » (photo comprise)
 *   monCarnet(demande)          → wt_carnet
 *   actionCoach(demande)        → wt_coach (photo et entretien : fonction Edge ; ville : OpenStreetMap)
 *   donneesTv(version)          → wt_tv (le QR code est dessiné ici, avec l'adresse du site)
 *
 * JavaScript ancien (ES5) : la TV de la salle le charge aussi.
 */
(function () {
  'use strict';
  var C = window.KC_CONFIG || {};
  var URL_SUPABASE = String(C.url || '').replace(/\/+$/, '');
  var CLE = String(C.cle || '');

  /** L'adresse du site (dossier racine), d'où qu'on vienne : /, /coach/, /admin/, tv.html… */
  function racine() {
    var a = window.location.href.split('#')[0].split('?')[0];
    a = a.replace(/[^\/]*$/, '');
    return a.replace(/(coach|admin)\/$/, '');
  }

  function poster(adresse, corps, succes, echec) {
    var x = new XMLHttpRequest();
    x.open('POST', adresse, true);
    x.setRequestHeader('Content-Type', 'application/json');
    x.setRequestHeader('apikey', CLE);
    // Les anciennes clés publiques sont des JWT ; les nouvelles (sb_publishable_…) se passent en « apikey » seulement.
    if (CLE.split('.').length === 3) x.setRequestHeader('Authorization', 'Bearer ' + CLE);
    x.timeout = 60000;
    x.onload = function () {
      var r = null;
      try { r = JSON.parse(x.responseText); } catch (e) {}
      if (x.status >= 200 && x.status < 300) succes(r); else echec(new Error('Réponse ' + x.status));
    };
    x.onerror = x.ontimeout = function () { echec(new Error('Pas de connexion avec le serveur. Réessaie.')); };
    x.send(JSON.stringify(corps));
  }
  function rpc(nom, args, succes, echec) { poster(URL_SUPABASE + '/rest/v1/rpc/' + nom, args, succes, echec); }
  function edge(corps, succes, echec) { poster(URL_SUPABASE + '/functions/v1/worldtour', corps, succes, echec); }

  // ───────── Recherche de ville (remplace le service Google Maps) ─────────
  function chercherVille(d, succes, echec) {
    var ville = String((d && d.ville) || '').replace(/\s+/g, ' ').trim();
    if (ville.length < 2) { succes({ ok: false, erreur: 'Ville : à remplir.' }); return; }
    var x = new XMLHttpRequest();
    x.open('GET', 'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=4&accept-language=fr&q=' + encodeURIComponent(ville), true);
    x.onload = function () {
      var liste = [];
      try { liste = JSON.parse(x.responseText); } catch (e) {}
      var arrondi = function (n) { return Math.round(Number(n) * 10000) / 10000; };
      succes({ ok: true, resultat: { villes: liste.slice(0, 4).map(function (r) {
        var a = r.address || {};
        return { adresse: r.display_name, nom: a.city || a.town || a.village || a.state || r.name || '', pays: a.country || '', lat: arrondi(r.lat), lon: arrondi(r.lon) };
      }) } });
    };
    x.onerror = function () { succes({ ok: false, erreur: 'La recherche ne répond pas. Saisis la latitude et la longitude à la main.' }); };
    x.send();
  }

  var FONCTIONS = {
    envoyerParticipation: function (recu, succes, echec) { edge({ action: 'envoyer', recu: recu }, succes, echec); },
    monCarnet: function (demande, succes, echec) { rpc('wt_carnet', { demande: demande }, succes, echec); },
    actionCoach: function (demande, succes, echec) {
      var a = demande && demande.action;
      if (a === 'photo' || a === 'entretien') { edge({ action: a, jeton: demande.jeton, donnees: demande.donnees }, succes, echec); return; }
      if (a === 'ville') { chercherVille(demande.donnees, succes, echec); return; }
      rpc('wt_coach', { demande: demande }, succes, echec);
    },
    donneesTv: function (version, succes, echec) {
      rpc('wt_tv', { version: version || '' }, function (d) { succes(completerTv(d)); }, echec);
    }
  };

  /** Ce que l'Apps Script calculait et que la base ne connaît pas : l'adresse du site et son QR code. */
  function completerTv(d) {
    if (d && d.fixe) {
      d.fixe.adresse = racine() + 'tv.html';
      d.fixe.qr = window.kcQrSvg ? window.kcQrSvg(racine()) : '';
    }
    return d;
  }

  /** google.script.run.withSuccessHandler(f).withFailureHandler(g).nom(arg) */
  function lanceur() {
    var succes = function () {}, echec = function () {};
    var l = {
      withSuccessHandler: function (f) { succes = f; return l; },
      withFailureHandler: function (f) { echec = f; return l; }
    };
    Object.keys(FONCTIONS).forEach(function (nom) {
      l[nom] = function (arg) {
        FONCTIONS[nom](arg, function (r) { succes(r); }, function (e) { echec(e); });
      };
    });
    return l;
  }
  window.google = window.google || {};
  window.google.script = { get run() { return lanceur(); } };

  // ───────── Pour les pages qui ont besoin des données avant de démarrer ─────────
  window.kcPont = {
    racine: racine,
    rpc: rpc,
    configure: !!(URL_SUPABASE && CLE && !/A_REMPLIR/.test(URL_SUPABASE + CLE)),
    /** Le formulaire adhérent, puis demarrer(D). */
    formulaire: function (demarrer, echec) {
      rpc('wt_formulaire', {}, function (D) { D.adresse = racine(); demarrer(D); }, echec);
    },
    heure: function (succes) { rpc('wt_heure', {}, function (ms) { succes(Number(ms)); }, function () {}); },
    tv: function (succes, echec) { FONCTIONS.donneesTv('', succes, echec || function () {}); },
    /** « ?c=k7mp-4xqr » → « K7MP4XQR », ou '' si ce n'est pas un code de carnet. */
    codeDuLien: function () {
      var m = /[?&]c=([^&#]*)/.exec(window.location.search);
      var c = m ? decodeURIComponent(m[1]).toUpperCase().replace(/[\s-]/g, '') : '';
      return /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/.test(c) ? c : '';
    }
  };
})();
