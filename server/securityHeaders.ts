import helmet from 'helmet';

export function buildHelmetMiddleware(isProd: boolean) {
  const scriptSrc = [
    "'self'",
    'https://apis.google.com',
    'https://www.gstatic.com',
    ...(isProd ? [] : ["'unsafe-inline'"]),
  ];

  const connectSrc = [
    "'self'",
    'https://*.googleapis.com',
    'https://securetoken.googleapis.com',
    'https://identitytoolkit.googleapis.com',
    'https://accounts.google.com',
    ...(isProd ? [] : ['ws:', 'wss:']),
  ];

  return helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc,
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
        imgSrc: [
          "'self'",
          'data:',
          'blob:',
          'https://*.googleusercontent.com',
          'https://*.gstatic.com',
          'https://www.google.com',
        ],
        connectSrc,
        frameSrc: [
          "'self'",
          'https://accounts.google.com',
          'https://*.firebaseapp.com',
          'https://*.web.app',
          'https://content.googleapis.com',
        ],
        frameAncestors: [
          "'self'",
          'https://aistudio.google.com',
          'https://*.google.com',
          'https://*.googleusercontent.com',
        ],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
    // Required for Firebase signInWithPopup() and AI Studio preview iframe compatibility
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginEmbedderPolicy: false,
    frameguard: false,
  });
}
