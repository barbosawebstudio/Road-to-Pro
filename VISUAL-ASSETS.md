# V7.1 visual direction and assets

Forest green, off-white and lime; responsive marketing/sign-in layout and athlete dashboard. The design concepts are not screenshots of implemented functionality. No invented testimonials, user counts or medical readiness percentages are displayed.

Photography sources (Pexels free stock license; https://www.pexels.com/license/):
- Hero: Franco Monsalvo, https://www.pexels.com/photo/soccer-player-training-on-field-in-action-38675878/
- Speed: Franco Monsalvo, https://www.pexels.com/photo/soccer-player-training-on-field-in-daylight-41118986/
- Strength: Tima Miroshnichenko, https://www.pexels.com/photo/a-man-doing-squats-5327530/
- Field: Theodor Meyer, https://www.pexels.com/photo/white-soccer-ball-on-green-grass-field-3999307/

Photos are illustrative, not customer images or endorsements. The optional build-time preparation downloads JPEGs into public/visuals; the app serves them locally. The checked-in original pitch SVG is the fallback when a download fails or local development has not fetched the images. No athlete data or credentials are sent to the photography provider.

Use npm run prepare:visuals to fetch the images during local development. npm run build runs this preparation automatically. No schema migrations or account provider configuration changes are required.
