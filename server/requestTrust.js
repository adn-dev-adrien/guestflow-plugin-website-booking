/**
 * Whether a booking request is set aside (specs/site/suspicious-site-requests.md rules 7-8): the site's connector says the
 * visitor's browser did not send it from a page of the site. No header (a connector not updated yet) sets nothing aside.
 */

const SET_ASIDE_NOTE = 'À vérifier : demande envoyée hors d’un navigateur habituel. Ni lien de paiement ni mail automatique.';

function isSetAside(req) {
  const site = req.headers?.['x-guestflow-visitor-fetch-site'];
  return site !== undefined && site !== 'same-origin';
}

module.exports = { isSetAside, SET_ASIDE_NOTE };
