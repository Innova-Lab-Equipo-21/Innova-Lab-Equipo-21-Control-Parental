// ==============================================================================
// Proyecto: BA Protege+
// Componente: WordSearchModal Styles
// Archivo: src/components/dashboard/protected/juegos/WordSearchModal.styles.ts
// Descripción: Estilos para el pasatiempo interactivo Sopa de letras siguiendo la
//              estética violeta de Pasatiempos cuidados y el modal de felicitaciones.
// ==============================================================================

import { StyleSheet, Dimensions } from 'react-native';
import { colors } from '../../../../theme/colors';

const { width } = Dimensions.get('window');
const CARD_MAX_WIDTH = Math.min(width * 0.94, 420);
const INNER_GRID_WIDTH = CARD_MAX_WIDTH - 52;
const CELL_SIZE = Math.floor(INNER_GRID_WIDTH / 9);

export const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  outerWrapper: {
    width: CARD_MAX_WIDTH,
    backgroundColor: '#F8FAFC',
    borderRadius: 26,
    padding: 16,
    maxHeight: '92%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 14,
    elevation: 12,
  },
  topHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  screenTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  closeIconButton: {
    width: 32,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeIconText: {
    fontSize: 20,
    fontWeight: '700',
    color: '#64748B',
    lineHeight: 22,
  },
  boardTabsRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 12,
  },
  boardTabPill: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderRadius: 12,
    backgroundColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boardTabPillActive: {
    backgroundColor: '#6338F9',
  },
  boardTabText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#5B21B6',
    textAlign: 'center',
  },
  boardTabTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  purpleFrame: {
    backgroundColor: '#6338F9',
    borderRadius: 22,
    padding: 10,
  },
  whiteBoardSheet: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  boardTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: '#1E1B4B',
    letterSpacing: 0.4,
    textAlign: 'center',
  },
  boardHintText: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
    marginTop: 2,
    marginBottom: 10,
    textAlign: 'center',
  },
  gridContainer: {
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
  },
  gridRow: {
    flexDirection: 'row',
  },
  gridCell: {
    width: CELL_SIZE,
    height: CELL_SIZE,
    borderWidth: 0.5,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  gridCellSelected: {
    backgroundColor: '#6338F9',
  },
  gridCellLetter: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  gridCellLetterSelected: {
    color: '#FFFFFF',
  },
  gridCellLetterFound: {
    color: '#1E1B4B',
    fontWeight: '900',
  },
  wordsSection: {
    width: '100%',
    marginTop: 10,
    paddingHorizontal: 6,
  },
  wordsHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  wordsSectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#4C1D95',
    letterSpacing: 0.2,
  },
  wordsCounterBadge: {
    fontSize: 11,
    fontWeight: '800',
    color: '#6338F9',
  },
  wordsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 6,
  },
  wordChip: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  wordChipFound: {
    backgroundColor: '#ECFDF5',
    borderColor: '#86EFAC',
  },
  wordBullet: {
    fontSize: 12,
    fontWeight: '900',
    color: '#6338F9',
    marginRight: 6,
  },
  wordBulletFound: {
    color: '#16A34A',
  },
  wordChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1E293B',
  },
  wordChipTextFound: {
    color: '#15803D',
    textDecorationLine: 'line-through',
  },
  celebrationOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    padding: 20,
    zIndex: 9999,
  },
  celebrationModalContent: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    paddingTop: 24,
    paddingHorizontal: 22,
    paddingBottom: 22,
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 8,
  },
  celebrationCloseBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    padding: 6,
    zIndex: 10,
  },
  celebrationCloseText: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.textSecondary,
    lineHeight: 18,
  },
  celebrationMascotImage: {
    width: 78,
    height: 78,
    alignSelf: 'center',
    marginBottom: 10,
    marginTop: 2,
  },
  celebrationTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: 8,
  },
  celebrationSubtitle: {
    fontSize: 13.5,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 12,
  },
  celebrationScoreBadge: {
    backgroundColor: colors.primaryLight,
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 14,
    marginBottom: 12,
    alignSelf: 'center',
  },
  celebrationScoreText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.primaryDark,
    textAlign: 'center',
    lineHeight: 19,
  },
  celebrationBody: {
    fontSize: 13.5,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 16,
  },
  celebrationSingleButtonRow: {
    width: '100%',
  },
  celebrationDualButtonRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
  },
  celebrationDualButtonItem: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
  },
});
