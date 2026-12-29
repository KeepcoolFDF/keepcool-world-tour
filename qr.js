/**
 * KEEPCOOL WORLD TOUR — qr.js
 * Dessine un QR code dans la page, sans service extérieur (repris de QrCode.gs).
 * Mode octet, correction M, versions 1 à 10. ES5 : la TV le charge aussi.
 */
(function () {
  'use strict';
  /** Par version : [octets de correction par bloc, [nombre de blocs, octets utiles]…] */
  var QR_BLOCS = [null,
    [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]],
    [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]], [26, [4, 43], [1, 44]]];
  var QR_ALIGNEMENTS = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
    [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

  /** Le QR en SVG : noir sur blanc, marge de 4 modules exigée par la norme. */
  function qrSvg_(texte) {
    var m = qrMatrice_(texte);
    var cote = m.length + 8;
    var trace = '';
    m.forEach(function (ligne, y) {
      ligne.forEach(function (noir, x) { if (noir) trace += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z'; });
    });
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + cote + ' ' + cote + '" shape-rendering="crispEdges">' +
      '<path fill="#fff" d="M0 0h' + cote + 'v' + cote + 'H0z"/><path fill="#000" d="' + trace + '"/></svg>';
  }

  /** Tableau de lignes ; true = module noir. */
  function qrMatrice_(texte) {
    var octets = qrOctets_(texte);
    var version = 1;
    while (version <= 10 && octets.length > qrCapacite_(version)) version++;
    if (version > 10) throw new Error('Adresse trop longue pour le QR code.');
    var flux = qrFlux_(octets, version);

    // On garde le masque qui donne le dessin le plus facile à lire.
    var meilleur = null;
    for (var masque = 0; masque < 8; masque++) {
      var m = qrDessiner_(flux, version, masque);
      var note = qrPenalite_(m);
      if (!meilleur || note < meilleur.note) meilleur = { m: m, note: note };
    }
    return meilleur.m;
  }

  function qrOctets_(texte) {
    return unescape(encodeURIComponent(texte)).split('').map(function (c) { return c.charCodeAt(0); });
  }

  function qrUtiles_(version) {
    return QR_BLOCS[version].slice(1).reduce(function (s, b) { return s + b[0] * b[1]; }, 0);
  }

  function qrCapacite_(version) {
    return qrUtiles_(version) - (version < 10 ? 2 : 3);
  }

  /** Données + correction d'erreurs, entrelacées dans l'ordre de la norme. */
  function qrFlux_(octets, version) {
    var bits = [];
    var pousser = function (valeur, longueur) {
      for (var i = longueur - 1; i >= 0; i--) bits.push((valeur >> i) & 1);
    };
    pousser(4, 4);
    pousser(octets.length, version < 10 ? 8 : 16);
    octets.forEach(function (o) { pousser(o, 8); });
    var total = qrUtiles_(version) * 8;
    for (var f = 0; f < 4 && bits.length < total; f++) bits.push(0);
    while (bits.length % 8) bits.push(0);
    for (var r = 0; bits.length < total; r++) pousser(r % 2 ? 0x11 : 0xEC, 8);

    var donnees = [];
    for (var i = 0; i < bits.length; i += 8) donnees.push(parseInt(bits.slice(i, i + 8).join(''), 2));

    var blocs = [];
    var position = 0;
    QR_BLOCS[version].slice(1).forEach(function (groupe) {
      for (var n = 0; n < groupe[0]; n++) {
        blocs.push(donnees.slice(position, position + groupe[1]));
        position += groupe[1];
      }
    });
    var corrections = blocs.map(function (b) { return qrCorrection_(b, QR_BLOCS[version][0]); });

    var flux = [];
    [blocs, corrections].forEach(function (liste) {
      var longueur = Math.max.apply(null, liste.map(function (b) { return b.length; }));
      for (var k = 0; k < longueur; k++) {
        liste.forEach(function (b) { if (k < b.length) flux.push(b[k]); });
      }
    });
    return flux;
  }

  /** Produit dans le corps à 256 éléments utilisé par la norme. */
  function qrProduit_(a, b) {
    var r = 0;
    for (; b; b >>= 1) {
      if (b & 1) r ^= a;
      a = a & 128 ? (a << 1) ^ 0x11D : a << 1;
    }
    return r;
  }

  /** Codes de Reed-Solomon d'un bloc. */
  function qrCorrection_(bloc, nombre) {
    var generateur = [1];
    var racine = 1;
    for (var i = 0; i < nombre; i++) {
      var suivant = generateur.concat([0]);
      generateur.forEach(function (g, j) { suivant[j + 1] ^= qrProduit_(g, racine); });
      generateur = suivant;
      racine = qrProduit_(racine, 2);
    }
    var reste = bloc.concat(generateur.slice(1).map(function () { return 0; }));
    for (var p = 0; p < bloc.length; p++) {
      var tete = reste[p];
      generateur.forEach(function (g, j) { reste[p + j] ^= qrProduit_(g, tete); });
    }
    return reste.slice(bloc.length);
  }

  function qrDessiner_(flux, version, masque) {
    var n = 17 + 4 * version;
    var m = [];
    for (var i = 0; i < n; i++) m.push(new Array(n).fill(null));

    // Les trois grands repères et leur bordure blanche.
    [[3, 3], [n - 4, 3], [3, n - 4]].forEach(function (c) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var x = c[0] + dx, y = c[1] + dy;
        if (x < 0 || y < 0 || x >= n || y >= n) continue;
        var d = Math.max(Math.abs(dx), Math.abs(dy));
        m[y][x] = d !== 2 && d !== 4;
      }
    });
    // Les petits repères, sauf là où un grand est déjà posé.
    QR_ALIGNEMENTS[version].forEach(function (cy) {
      QR_ALIGNEMENTS[version].forEach(function (cx) {
        if (m[cy][cx] !== null) return;
        for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) {
          m[cy + dy][cx + dx] = Math.max(Math.abs(dx), Math.abs(dy)) !== 1;
        }
      });
    });
    for (var t = 8; t < n - 8; t++) m[6][t] = m[t][6] = t % 2 === 0;

    // Format (correction M + masque), écrit deux fois.
    var format = masque;
    for (var f = 0; f < 10; f++) format = (format << 1) ^ ((format >> 9) * 0x537);
    var bitsFormat = ((masque << 10) | format) ^ 0x5412;
    for (var b = 0; b < 15; b++) {
      var noir = ((bitsFormat >> b) & 1) === 1;
      if (b < 8) m[8][n - 1 - b] = noir; else m[n - 15 + b][8] = noir;
      if (b < 6) m[b][8] = noir;
      else if (b < 8) m[b + 1][8] = noir;
      else if (b === 8) m[8][7] = noir;
      else m[8][14 - b] = noir;
    }
    m[n - 8][8] = true;

    if (version >= 7) {
      var v = version;
      for (var k = 0; k < 12; k++) v = (v << 1) ^ ((v >> 11) * 0x1F25);
      var bitsVersion = (version << 12) | v;
      for (var q = 0; q < 18; q++) {
        var on = ((bitsVersion >> q) & 1) === 1;
        m[Math.floor(q / 3)][n - 11 + q % 3] = on;
        m[n - 11 + q % 3][Math.floor(q / 3)] = on;
      }
    }

    // Les données serpentent par colonnes de deux, depuis le coin bas droit.
    var indice = 0;
    var monte = true;
    for (var droite = n - 1; droite > 0; droite -= 2) {
      if (droite === 6) droite = 5;
      for (var pas = 0; pas < n; pas++) {
        var ligne = monte ? n - 1 - pas : pas;
        for (var cote = 0; cote < 2; cote++) {
          var col = droite - cote;
          if (m[ligne][col] !== null) continue;
          var bit = indice < flux.length * 8 && ((flux[indice >> 3] >> (7 - (indice & 7))) & 1) === 1;
          indice++;
          m[ligne][col] = bit !== qrMasque_(masque, ligne, col);
        }
      }
      monte = !monte;
    }
    return m;
  }

  function qrMasque_(masque, l, c) {
    switch (masque) {
      case 0: return (l + c) % 2 === 0;
      case 1: return l % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (l + c) % 3 === 0;
      case 4: return (Math.floor(l / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return (l * c) % 2 + (l * c) % 3 === 0;
      case 6: return ((l * c) % 2 + (l * c) % 3) % 2 === 0;
      default: return ((l + c) % 2 + (l * c) % 3) % 2 === 0;
    }
  }

  /** Plus la note est basse, plus le dessin est facile à lire. */
  function qrPenalite_(m) {
    var n = m.length;
    var note = 0;
    var noirs = 0;
    var lignes = m.map(function (l) { return l.map(function (x) { return x ? '1' : '0'; }).join(''); });
    var colonnes = m.map(function (_, c) { return m.map(function (l) { return l[c] ? '1' : '0'; }).join(''); });
    lignes.concat(colonnes).forEach(function (s) {
      (s.match(/0{5,}|1{5,}/g) || []).forEach(function (serie) { note += serie.length - 2; });
      for (var i = 0; i + 11 <= n; i++) {
        var morceau = s.substr(i, 11);
        if (morceau === '10111010000' || morceau === '00001011101') note += 40;
      }
    });
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
      if (m[y][x]) noirs++;
      if (y && x && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) note += 3;
    }
    return note + Math.floor(Math.abs(noirs * 20 - n * n * 10) / (n * n)) * 10;
  }

  window.kcQrSvg = qrSvg_;
})();
