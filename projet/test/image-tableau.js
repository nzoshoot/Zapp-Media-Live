// Les images de tableau de marque pour les tests : la vraie photo si elle est là (elle ne part jamais en ligne), et le tableau dessiné
const fs = require('fs'), path = require('path');
exports.toutes = ['tableau-basket.jpg', 'tableau-dessine.jpg'].map((f) => path.join(__dirname, f)).filter((f) => fs.existsSync(f));
exports.image = exports.toutes[0];
