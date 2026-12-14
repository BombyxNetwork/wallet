# Bombyx Wallet

## Use your local wallet

Run `bombyxd wallet serve` and open the URL it prints. You can receive and send BOMX, review transactions, authorize orders, and interact with contracts. Private keys stay in the local wallet process.

## Preview the browser extension

Run `npm run dev` and open the [installation guide](http://127.0.0.1:3005/) or the [interactive preview](http://127.0.0.1:3005/?demo). The preview uses sample data and simulates payment reviews. It never signs or broadcasts transactions. Never send funds to a sample address.

## Build and test

Run `npm test`, `npm run typecheck`, and `npm run build`. The build also exports the embedded wallet interface. Rebuild `bombyxd` to include the updated interface.
