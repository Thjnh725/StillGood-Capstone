import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, radius } from '../theme/tokens';

const EMBLEM = require('../../../assets/brand-emblem-white.png');

type SplashLoadingViewProps = {
  message?: string;
  fontsLoaded?: boolean;
};

export function SplashLoadingView({
  message = 'Đang chuẩn bị gian hàng…',
  fontsLoaded = false,
}: SplashLoadingViewProps) {
  const insets = useSafeAreaInsets();
  const [intro] = useState(() => new Animated.Value(0));
  const [shimmerX] = useState(() => new Animated.Value(-84));

  useEffect(() => {
    Animated.timing(intro, {
      toValue: 1,
      duration: 380,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmerX, {
          toValue: 196,
          duration: 1050,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(shimmerX, {
          toValue: -84,
          duration: 0,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [intro, shimmerX]);

  const heroScale = intro.interpolate({
    inputRange: [0, 1],
    outputRange: [0.94, 1],
  });

  const blackFont = fontsLoaded ? { fontFamily: fonts.black } : { fontWeight: '800' as const };
  const boldFont = fontsLoaded ? { fontFamily: fonts.bold } : { fontWeight: '700' as const };
  const mediumFont = fontsLoaded ? { fontFamily: fonts.medium } : { fontWeight: '500' as const };
  const regularFont = fontsLoaded ? { fontFamily: fonts.regular } : { fontWeight: '400' as const };

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: Math.max(insets.top + 16, 48),
          paddingBottom: Math.max(insets.bottom + 24, 36),
        },
      ]}
    >
      <StatusBar style="light" />

      {/* Decorative brand atmosphere */}
      <View pointerEvents="none" style={styles.bgDecor}>
        <View style={styles.glowTopRight} />
        <View style={styles.ringTopRight} />
        <View style={styles.glowBottomLeft} />
        <View style={styles.glowAccent} />
      </View>

      {/* Top spacer to keep brand hero balanced above center */}
      <View style={styles.topSpacer} />

      <Animated.View
        style={[
          styles.hero,
          {
            opacity: intro.interpolate({ inputRange: [0, 1], outputRange: [0.65, 1] }),
            transform: [{ scale: heroScale }],
          },
        ]}
      >
        <View style={styles.emblemHalo}>
          <View style={styles.emblemTile}>
            <Image source={EMBLEM} style={styles.emblemImage} resizeMode="contain" />
          </View>
          <View style={styles.cornerDot} />
        </View>

        <View style={styles.wordmarkRow}>
          <Text style={[styles.brandName, blackFont]}>StillGood</Text>
          <Text style={[styles.brandDot, blackFont]}>.</Text>
        </View>

        <View style={styles.accentBar} />

        <Text style={[styles.taglinePrimary, boldFont]}>Thực phẩm chuẩn ngon</Text>
        <Text style={[styles.taglineSecondary, mediumFont]}>
          Tiết kiệm mỗi ngày  •  Sống xanh bền vững
        </Text>

        <View style={styles.highlightsRow}>
          <View style={styles.highlightChip}>
            <View style={styles.chipDot} />
            <Text style={[styles.highlightText, mediumFont]}>Hạn dùng minh bạch</Text>
          </View>
          <View style={styles.highlightChip}>
            <View style={styles.chipDot} />
            <Text style={[styles.highlightText, mediumFont]}>Ưu đãi đến 50%</Text>
          </View>
        </View>
      </Animated.View>

      <View style={styles.footer}>
        <View style={styles.progressTrack}>
          <Animated.View
            style={[
              styles.progressFill,
              { transform: [{ translateX: shimmerX }] },
            ]}
          />
        </View>
        <Text style={[styles.loadingText, mediumFont]}>{message}</Text>
        <Text style={[styles.versionText, regularFont]}>Phiên bản 1.0.0</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.primary,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    overflow: 'hidden',
  },
  bgDecor: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  glowTopRight: {
    position: 'absolute',
    width: 320,
    height: 320,
    borderRadius: 160,
    top: -100,
    right: -95,
    backgroundColor: 'rgba(23, 166, 91, 0.34)',
  },
  ringTopRight: {
    position: 'absolute',
    width: 240,
    height: 240,
    borderRadius: 120,
    top: -55,
    right: -55,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  glowBottomLeft: {
    position: 'absolute',
    width: 300,
    height: 300,
    borderRadius: 150,
    bottom: -115,
    left: -95,
    backgroundColor: 'rgba(4, 79, 42, 0.45)',
  },
  glowAccent: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: 70,
    bottom: 110,
    right: -55,
    backgroundColor: 'rgba(255, 218, 39, 0.08)',
  },
  topSpacer: {
    height: 12,
  },
  hero: {
    alignItems: 'center',
    width: '100%',
  },
  emblemHalo: {
    width: 124,
    height: 124,
    borderRadius: 38,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
  },
  emblemTile: {
    width: 96,
    height: 96,
    borderRadius: 30,
    backgroundColor: colors.primaryDark,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#022C17',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 18,
    elevation: 8,
  },
  emblemImage: {
    width: 60,
    height: 46,
  },
  cornerDot: {
    position: 'absolute',
    top: -3,
    right: -3,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.accent,
    borderWidth: 3,
    borderColor: colors.primary,
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  brandName: {
    fontSize: 40,
    color: '#FFFFFF',
    letterSpacing: -1.1,
  },
  brandDot: {
    fontSize: 42,
    color: colors.accent,
  },
  accentBar: {
    width: 40,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    marginTop: 12,
    marginBottom: 14,
  },
  taglinePrimary: {
    fontSize: 16,
    color: '#FFFFFF',
    textAlign: 'center',
    letterSpacing: 0.1,
  },
  taglineSecondary: {
    fontSize: 13.5,
    color: 'rgba(230, 247, 237, 0.88)',
    textAlign: 'center',
    marginTop: 4,
  },
  highlightsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 18,
  },
  highlightChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  chipDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.accent,
  },
  highlightText: {
    fontSize: 12,
    color: '#F0FAF2',
  },
  footer: {
    alignItems: 'center',
    gap: 9,
    width: '100%',
  },
  progressTrack: {
    width: 196,
    height: 5,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    overflow: 'hidden',
  },
  progressFill: {
    width: 84,
    height: '100%',
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  loadingText: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.92)',
    marginTop: 2,
  },
  versionText: {
    fontSize: 11,
    color: 'rgba(230, 247, 237, 0.62)',
    letterSpacing: 0.2,
  },
});
