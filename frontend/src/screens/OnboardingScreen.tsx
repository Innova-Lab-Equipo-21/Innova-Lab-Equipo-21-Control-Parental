// ==============================================================================
// Proyecto: BA Protege+
// Componente: Frontend Mobile (Pantalla de Onboarding - Flujo Wizard de 3 Pantallas)
// Archivo: src/screens/OnboardingScreen.tsx
// Descripción: Flujo guiado de 3 pantallas wizard exactamente alineado al diseño oficial:
//              Paso 1: Bienvenida, propósito de protección y capacidades clave.
//              Paso 2: Explicación de los 2 modos operativos (Modo Responsable y Modo Protegido).
//              Paso 3: Video explicativo local (app_baprotegemas.mp4) con reproducción
//                      automática y opción de visualización en pantalla completa.
// ==============================================================================

import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  Pressable,
  Modal,
  StatusBar,
  StyleSheet,
  NativeSyntheticEvent,
} from 'react-native';
import { Logo } from '../components/Logo';
import { Icon } from '../components/Icon';
import {
  SplashVideoProgressEvent,
  SplashVideoView,
} from '../components/SplashVideoView';
import { AppMode } from '../types';
import { styles } from './OnboardingScreen.styles';

const ONBOARDING_VIDEO_RESOURCE = 'app_baprotegemas';

function formatVideoTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
}

interface VideoControlsBarProps {
  currentTimeMs: number;
  durationMs: number;
  onRestart: () => void;
  onScrubStart: (targetMs: number) => void;
  onScrubMove: (targetMs: number) => void;
  onScrubEnd: (targetMs: number) => void;
  showFullscreenButton?: boolean;
  onOpenFullscreen?: () => void;
  fullscreen?: boolean;
}

const VideoControlsBar: React.FC<VideoControlsBarProps> = ({
  currentTimeMs,
  durationMs,
  onRestart,
  onScrubStart,
  onScrubMove,
  onScrubEnd,
  showFullscreenButton = false,
  onOpenFullscreen,
  fullscreen = false,
}) => {
  const [trackWidth, setTrackWidth] = useState<number>(0);

  const safeDuration = durationMs > 0 ? durationMs : 1;
  const clampedCurrent = Math.max(0, Math.min(currentTimeMs, safeDuration));
  const progressRatio = durationMs > 0 ? clampedCurrent / safeDuration : 0;
  const progressPct = Math.max(0, Math.min(100, progressRatio * 100));
  const thumbLeft =
    trackWidth > 0
      ? Math.max(0, Math.min(trackWidth - 14, progressRatio * trackWidth - 7))
      : 0;

  const computeTargetMs = (locationX: number): number => {
    if (trackWidth <= 0 || durationMs <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, locationX / trackWidth));
    return Math.round(ratio * durationMs);
  };

  return (
    <View
      style={[
        styles.videoControlsBar,
        fullscreen && styles.videoControlsBarFullscreen,
      ]}
    >
      <TouchableOpacity
        style={styles.videoControlIconButton}
        onPress={onRestart}
        activeOpacity={0.8}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityRole="button"
        accessibilityLabel="Reiniciar video"
      >
        <Text style={styles.videoControlIconText}>↺</Text>
      </TouchableOpacity>

      <Text style={styles.videoTimeLabel} numberOfLines={1}>
        {formatVideoTime(clampedCurrent)}
      </Text>

      <View
        style={styles.seekBarTouchArea}
        onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => onScrubStart(computeTargetMs(e.nativeEvent.locationX))}
        onResponderMove={(e) => onScrubMove(computeTargetMs(e.nativeEvent.locationX))}
        onResponderRelease={(e) => onScrubEnd(computeTargetMs(e.nativeEvent.locationX))}
        accessibilityRole="adjustable"
        accessibilityLabel="Barra de progreso del video"
      >
        <View style={styles.seekBarTrack} pointerEvents="none">
          <View style={[styles.seekBarFill, { width: `${progressPct}%` }]} />
        </View>
        <View
          style={[styles.seekBarThumb, { left: thumbLeft }]}
          pointerEvents="none"
        />
      </View>

      <Text style={styles.videoTimeLabel} numberOfLines={1}>
        {formatVideoTime(durationMs)}
      </Text>

      {showFullscreenButton && onOpenFullscreen && (
        <TouchableOpacity
          style={styles.fullscreenCornerButton}
          onPress={onOpenFullscreen}
          activeOpacity={0.85}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel="Ver video en pantalla completa"
        >
          <Text style={styles.fullscreenCornerIcon}>⛶</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

interface OnboardingScreenProps {
  onComplete: () => void;
  onSelectMode?: (mode: AppMode) => void;
  initialStep?: 1 | 2 | 3;
  completeButtonText?: string;
}

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({
  onComplete,
  initialStep = 1,
  completeButtonText,
}) => {
  // Estado del Wizard: Paso 1, 2 o 3
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(initialStep);

  // Estados del Video (Paso 3) — reproducción automática al ingresar al Paso 3
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [currentTimeMs, setCurrentTimeMs] = useState<number>(0);
  const [durationMs, setDurationMs] = useState<number>(0);
  const [seekToMs, setSeekToMs] = useState<number>(-1);
  const [seekToken, setSeekToken] = useState<number>(0);
  const isScrubbingRef = useRef<boolean>(false);

  useEffect(() => {
    if (initialStep) {
      setWizardStep(initialStep);
    }
  }, [initialStep]);

  const handleGoToStep = (nextStep: 1 | 2 | 3) => {
    setIsFullscreen(false);
    setIsPaused(false);
    setCurrentTimeMs(0);
    setSeekToMs(-1);
    setWizardStep(nextStep);
  };

  const handleTogglePause = () => {
    setIsPaused((prev) => !prev);
  };

  const handleSeekTo = (targetMs: number) => {
    const clamped = Math.max(0, durationMs > 0 ? Math.min(targetMs, durationMs) : targetMs);
    setCurrentTimeMs(clamped);
    setSeekToMs(clamped);
    setSeekToken((prev) => prev + 1);
  };

  const handleRestartVideo = () => {
    setIsPaused(false);
    handleSeekTo(0);
  };

  const handleVideoProgress = (event: NativeSyntheticEvent<SplashVideoProgressEvent>) => {
    const { currentTimeMs: pos, durationMs: dur } = event.nativeEvent;
    if (typeof dur === 'number' && dur > 0) {
      setDurationMs(dur);
    }
    if (!isScrubbingRef.current && typeof pos === 'number' && pos >= 0) {
      setCurrentTimeMs(pos);
    }
  };

  const handleScrubStart = (targetMs: number) => {
    isScrubbingRef.current = true;
    setCurrentTimeMs(targetMs);
  };

  const handleScrubMove = (targetMs: number) => {
    setCurrentTimeMs(targetMs);
  };

  const handleScrubEnd = (targetMs: number) => {
    isScrubbingRef.current = false;
    handleSeekTo(targetMs);
  };

  const handleOpenFullscreen = () => {
    setSeekToMs(currentTimeMs);
    setSeekToken((prev) => prev + 1);
    setIsFullscreen(true);
  };

  const handleCloseFullscreen = () => {
    setSeekToMs(currentTimeMs);
    setSeekToken((prev) => prev + 1);
    setIsFullscreen(false);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContainer}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <View style={styles.mainContent}>
          {/* Encabezado con Logotipo Oficial Completo Centrado */}
          <View style={styles.headerLogoContainer}>
            <Logo variant="complete" size="md" align="center" />
          </View>

          {/* Stepper Progress Bar con 3 Pasos */}
          <View style={styles.stepperWrapper}>
            <View style={styles.stepperRow}>
              {[1, 2, 3].map((stepNum, idx) => {
                const isCompleted = wizardStep > stepNum;
                const isCurrent = wizardStep === stepNum;
                const isActive = isCurrent || isCompleted;

                return (
                  <React.Fragment key={stepNum}>
                    <TouchableOpacity
                      style={[
                        styles.stepCircle,
                        isActive ? styles.stepCircleActive : styles.stepCircleInactive,
                      ]}
                      onPress={() => handleGoToStep(stepNum as 1 | 2 | 3)}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.stepCircleNum,
                          isActive
                            ? styles.stepCircleNumActive
                            : styles.stepCircleNumInactive,
                        ]}
                      >
                        {stepNum}
                      </Text>
                    </TouchableOpacity>

                    {idx < 2 && (
                      <View
                        style={[
                          styles.stepConnectorLine,
                          wizardStep > stepNum
                            ? styles.stepConnectorLineActive
                            : styles.stepConnectorLineInactive,
                        ]}
                      />
                    )}
                  </React.Fragment>
                );
              })}
            </View>
          </View>

          {/* ======================================================== */}
          {/* PASO 1: BIENVENIDA Y PROPÓSITO DE PROTECCIÓN             */}
          {/* ======================================================== */}
          {wizardStep === 1 && (
            <View style={styles.contentCard}>
              <Text style={styles.mainTitle}>¡Te damos la bienvenida a BA Protege +!</Text>
              <Text style={styles.subtitleBold}>
                Una herramienta pensada para acompañar a quienes más lo necesitan.
              </Text>

              <View style={styles.highlightsList}>
                <View style={styles.highlightCard}>
                  <View style={styles.bulletIconWrapper}>
                    <Icon name="escudo" size={24} color="#007AFF" />
                  </View>
                  <Text style={styles.highlightText}>
                    Bloqueamos sitios de juegos y apuestas ilegales no autorizados por la Lotería de la Ciudad de Buenos Aires (LOTBA) para que ningún dispositivo con esta app pueda acceder a ellos.
                  </Text>
                </View>

                <View style={styles.highlightCard}>
                  <View style={styles.bulletIconWrapper}>
                    <Icon name="manos" size={24} color="#007AFF" />
                  </View>
                  <Text style={styles.highlightText}>
                    Buscamos prevenir el consumo digital problemático y contamos con material interactivo para hablar en casa sobre hábitos de navegación saludables.
                  </Text>
                </View>

                <View style={styles.highlightCard}>
                  <View style={styles.bulletIconWrapper}>
                    <Icon name="corazon" size={24} color="#007AFF" />
                  </View>
                  <Text style={styles.highlightText}>
                    En BA Protege + te cuidamos a vos y a los tuyos.
                  </Text>
                </View>
              </View>
            </View>
          )}

          {/* ======================================================== */}
          {/* PASO 2: CÓMO FUNCIONA LA APP Y LOS 2 MODOS              */}
          {/* ======================================================== */}
          {wizardStep === 2 && (
            <View style={styles.contentCard}>
              <Text style={styles.mainTitle}>¿Cómo funciona la app?</Text>
              <Text style={styles.subtitleBold}>
                Podés usarla de dos formas distintas:
              </Text>

              <View style={styles.cardsContainer}>
                {/* Tarjeta 1: Modo Responsable */}
                <View style={styles.modeCard}>
                  <View style={styles.modeCardHeader}>
                    <Text style={styles.modeCardHeaderTitle}>Modo responsable</Text>
                  </View>
                  <View style={styles.modeCardBody}>
                    <View style={styles.checkItem}>
                      <Icon name="check" size={24} color="#007AFF" style={styles.checkIconWrapper} />
                      <Text style={styles.checkText}>
                        Podés agregar sitios y apps personalizados para proteger a personas de tu entorno desde tu dispositivo.
                      </Text>
                    </View>
                    <View style={styles.checkItem}>
                      <Icon name="check" size={24} color="#007AFF" style={styles.checkIconWrapper} />
                      <Text style={styles.checkText}>
                        Acompañás el bienestar digital y definís los límites de uso de las aplicaciones tanto para vos como para quienes te importan.
                      </Text>
                    </View>
                  </View>
                </View>

                {/* Tarjeta 2: Modo Protegido */}
                <View style={styles.modeCard}>
                  <View style={styles.modeCardHeader}>
                    <Text style={styles.modeCardHeaderTitle}>Modo protegido</Text>
                  </View>
                  <View style={styles.modeCardBody}>
                    <View style={styles.checkItem}>
                      <Icon name="check" size={24} color="#007AFF" style={styles.checkIconWrapper} />
                      <Text style={styles.checkText}>
                        Tu dispositivo recibe la protección de una persona responsable.
                      </Text>
                    </View>
                    <View style={styles.checkItem}>
                      <Icon name="check" size={24} color="#007AFF" style={styles.checkIconWrapper} />
                      <Text style={styles.checkText}>
                        Accedés a material interactivo para charlar en casa sobre hábitos digitales saludables.
                      </Text>
                    </View>
                  </View>
                </View>
              </View>
            </View>
          )}

          {/* ======================================================== */}
          {/* PASO 3: EXPLICACIÓN EN VIDEO (app_baprotegemas.mp4)      */}
          {/* ======================================================== */}
          {wizardStep === 3 && (
            <View style={styles.contentCardStep3}>
              <Text style={styles.mainTitle}>¿Tenés dudas?</Text>
              <Text style={styles.subtitleBold}>
                Te explicamos el paso a paso en este video:
              </Text>

              {/* Reproductor vertical local con reproducción automática y barra inferior de controles */}
              <View style={styles.videoWrapperStep3}>
                <View style={styles.videoContainerVertical}>
                  <View style={styles.videoNativePlayer}>
                    {!isFullscreen && (
                      <SplashVideoView
                        resourceName={ONBOARDING_VIDEO_RESOURCE}
                        resizeMode="contain"
                        muted={false}
                        repeat
                        paused={isPaused}
                        reportProgress
                        seekToMs={seekToMs}
                        seekToken={seekToken}
                        onVideoProgress={handleVideoProgress}
                        style={styles.videoNativePlayer}
                      />
                    )}
                  </View>

                  <Pressable
                    style={styles.videoTapOverlay}
                    onPress={handleTogglePause}
                    accessibilityRole="button"
                    accessibilityLabel={isPaused ? 'Reproducir video' : 'Pausar video'}
                  >
                    {isPaused && (
                      <View style={styles.videoPlayCircle}>
                        <Text style={styles.videoPlayIcon}>▶</Text>
                      </View>
                    )}
                  </Pressable>

                  <VideoControlsBar
                    currentTimeMs={currentTimeMs}
                    durationMs={durationMs}
                    onRestart={handleRestartVideo}
                    onScrubStart={handleScrubStart}
                    onScrubMove={handleScrubMove}
                    onScrubEnd={handleScrubEnd}
                    showFullscreenButton
                    onOpenFullscreen={handleOpenFullscreen}
                  />
                </View>
              </View>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Modal de reproducción en pantalla completa para el video del Paso 3 */}
      <Modal
        visible={wizardStep === 3 && isFullscreen}
        animationType="fade"
        supportedOrientations={['portrait', 'landscape']}
        onRequestClose={handleCloseFullscreen}
      >
        <SafeAreaView style={styles.fullscreenModalContainer}>
          <StatusBar
            backgroundColor="#000000"
            barStyle="light-content"
          />

          <SplashVideoView
            resourceName={ONBOARDING_VIDEO_RESOURCE}
            resizeMode="contain"
            muted={false}
            repeat
            paused={isPaused}
            reportProgress
            seekToMs={seekToMs}
            seekToken={seekToken}
            onVideoProgress={handleVideoProgress}
            style={StyleSheet.absoluteFill}
          />

          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={handleTogglePause}
            accessibilityRole="button"
            accessibilityLabel={isPaused ? 'Reproducir video' : 'Pausar video'}
          >
            {isPaused && (
              <View style={styles.fullscreenPlayOverlay}>
                <View style={styles.videoPlayCircle}>
                  <Text style={styles.videoPlayIcon}>▶</Text>
                </View>
              </View>
            )}
          </Pressable>

          <TouchableOpacity
            style={styles.fullscreenCloseButton}
            onPress={handleCloseFullscreen}
            activeOpacity={0.85}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Cerrar pantalla completa"
          >
            <Text style={styles.fullscreenCloseText}>✕ Cerrar</Text>
          </TouchableOpacity>

          <VideoControlsBar
            currentTimeMs={currentTimeMs}
            durationMs={durationMs}
            onRestart={handleRestartVideo}
            onScrubStart={handleScrubStart}
            onScrubMove={handleScrubMove}
            onScrubEnd={handleScrubEnd}
            fullscreen
          />
        </SafeAreaView>
      </Modal>

      {/* ======================================================== */}
      {/* RODAPÉ DE LA TELA (FOOTER) - BOTONES DE ACCIÓN DEL APP   */}
      {/* ======================================================== */}
      <View style={styles.footerContainer}>
        {wizardStep === 1 && (
          <View style={styles.dualButtonContainer}>
            <View style={styles.buttonSpacer} />
            <TouchableOpacity
              style={styles.primaryButtonHalf}
              onPress={() => handleGoToStep(2)}
              activeOpacity={0.85}
            >
              <Text style={styles.primaryButtonText}>Continuar</Text>
            </TouchableOpacity>
          </View>
        )}

        {wizardStep === 2 && (
          <View style={styles.dualButtonContainer}>
            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={() => handleGoToStep(1)}
              activeOpacity={0.85}
            >
              <Text style={styles.secondaryButtonText}>Volver</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.primaryButtonHalf}
              onPress={() => handleGoToStep(3)}
              activeOpacity={0.85}
            >
              <Text style={styles.primaryButtonText}>Continuar</Text>
            </TouchableOpacity>
          </View>
        )}

        {wizardStep === 3 && (
          <View style={styles.dualButtonContainer}>
            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={() => handleGoToStep(2)}
              activeOpacity={0.85}
            >
              <Text style={styles.secondaryButtonText}>Volver</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.primaryButtonHalf}
              onPress={() => {
                setIsFullscreen(false);
                setIsPaused(false);
                onComplete();
              }}
              activeOpacity={0.85}
            >
              <Text style={styles.primaryButtonText}>{completeButtonText || 'Elegir modo'}</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
};

