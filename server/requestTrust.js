/**
 * Whether a booking request is set aside (specs/site/suspicious-site-requests.md rules 7-8): the site's connector says the
 * visitor's browser did not send it from a page of the site. No header (a connector not updated yet) sets nothing aside.
 */

const SET_ASIDE_NOTE = 'À vérifier : demande envoyée hors d’un navigateur habituel. Ni lien de paiement ni mail automatique.';

function isSetAside(req) {
  const site = req.headers?.['x-guestflow-visitor-fetch-site'];
  return site !== undefined && site !== 'same-origin';
}

/** What a request set aside asked of a quote it does not change (rule 11), for the operator to apply by hand. */
function askedLine(value) {
  const party = [['Adultes', value.adults], ['ados', value.teens], ['enfants', value.children], ['bébés', value.babies]]
    .map(([label, n]) => `${label} : ${Number(n || 0)}`);
  const times = [value.checkInTime && `arrivée ${value.checkInTime}`, value.checkOutTime && `départ ${value.checkOutTime}`].filter(Boolean);
  return `À vérifier, devis non modifié. Demandé : ${[...party, ...times].join(', ')}. Options et codes non repris.`;
}

module.exports = { isSetAside, askedLine, SET_ASIDE_NOTE };
