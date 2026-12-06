// ==============================================================================
// Proyecto: BA Protege+
// Componente: Frontend Mobile
// Archivo: index.js
// Descripción: Registro de la aplicación en el AppRegistry de React Native.
// ==============================================================================

import { AppRegistry } from 'react-native';
import App from './src/App';
import { registerBackgroundPushHandler } from './src/services/pushNotifications.service';

registerBackgroundPushHandler();

AppRegistry.registerComponent('BAProtege', () => App);
