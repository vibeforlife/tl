# Travel Lore V1

Clean rebuild foundation for Travel Lore.

## Locked V1 decisions

- Journey is the sharing/security boundary.
- Journey fields: name, place, required start date, required end date.
- Roles: owner, editor, viewer.
- Only owners manage collaborators.
- Entries belong to a Journey.
- Entry locations use Mapbox plus manual latitude/longitude entry.
- Firebase Storage holds entry photos and Journey covers. A Journey can also link to a Google Photos album.
- Email/password is the initial Firebase authentication provider.

## Important

This project is intentionally not based on the corrupted legacy source project.
The legacy Firestore rules are historical evidence; the new rules must enforce Journey-level authorization.

See [testing](docs/TESTING.md) for synthetic local setup and [deployment](docs/DEPLOYMENT.md) for staging. Never use production settings for tests.
