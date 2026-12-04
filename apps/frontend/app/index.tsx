
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type TextInputInstance,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import Head from 'expo-router/head';
import { KeyboardController } from 'react-native-keyboard-controller';
import Animated, {
  FadeInDown,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { useDesktop } from '@/hooks/useDesktop';
import { useKeyboardProgress } from '@/hooks/useKeyboard';
import { useSidebarEdge, useSidebarInset } from '@/hooks/useSidebarCollapsed';
import {
  openSidebarDrawer,
  settleSidebarDrawer,
  useSidebarDrawer,
  useSidebarDrawerProgress,
} from '@/hooks/useSidebarDrawer';
import { fonts } from '@/constants/colors';
import { DURATION, EASE_OUT, SPRING } from '@/constants/motion';
import {
  CHROME_TOP,
  composerBottomPad,
  COMPOSER_KEYBOARD_PAD,
  PHONE_SHORT_MAX_HEIGHT,
  phoneGutter,
  phoneMarkHeight,
  phoneSize,
  READING_COLUMN,
  SIDEBAR_WIDTH,
  THREAD_GAP,
  threadContentTop,
} from '@/constants/layout';
import { withAlpha } from '@/lib/color';
import { setAskExit } from '@/lib/askExit';
import { tickHaptic } from '@/lib/haptics';
import { toast } from '@/lib/toast';
import { heading } from '@/lib/semantics';
import { useScreenLandmark } from '@/hooks/useScreenLandmark';
import { AnsariMarkSpin } from '@/components/AnsariMarkSpin';
import { AskedQuestion } from '@/components/AskedQuestion';
import { ChatInput } from '@/components/ChatInput';
import { EdgeSwipe } from '@/components/EdgeSwipe';
import { GlassCircleButton } from '@/components/GlassCircleButton';
import { KeyboardAvoidingViewCompat } from '@/components/KeyboardAvoidingViewCompat';
import {
  Placeholder,
  PlaceholderLine,
} from '@/components/Placeholder';
import { PressableScale } from '@/components/PressableScale';
import { ThinkingLine } from '@/components/ThinkingLine';
import {
  getListConversationsQueryKey,
  getListSuggestedQuestionsQueryKey,
  useCreateConversation,
  useListSuggestedQuestions,
} from '@/lib/api';
import { RADIUS, rounded } from '@/constants/radius';

const MIN_EXIT_MS = 460;

const QUESTION_ENTER = FadeInDown.duration(DURATION.enter)
  .easing(EASE_OUT)
  .reduceMotion(ReduceMotion.System);

const PAN_X =
  Platform.OS === 'web' ? ({ touchAction: 'pan-x' } as object) : null;

export default function HomeScreen() {
  const colors = useColors();
  const screenLandmark = useScreenLandmark();

  const [isFocused, setIsFocused] = useState(true);

  useFocusEffect(
    React.useCallback(() => {
      setIsFocused(true);
      setPendingQuestion(null);
      setAskExit(false);
      return () => setIsFocused(false);
    }, []),
  );

  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);

  const desktop = useDesktop();
  const sidebarInset = useSidebarInset();
  const sidebarEdge = useSidebarEdge();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();

  const gutter = phoneGutter(screenWidth);
  const size = phoneSize(screenWidth);
  const shortWindow = screenHeight <= PHONE_SHORT_MAX_HEIGHT;
  const markHeight = phoneMarkHeight(
    screenWidth,
    screenHeight - insets.top - insets.bottom,
  );

  const shelfPad = {
    paddingLeft: gutter,
    paddingRight: gutter + 12,
  };

  const chipMax = {
    maxWidth: Math.min(260, screenWidth - gutter * 2 - 44),
  };

  const kb = useKeyboardProgress();
  const nativeKeyboard = Platform.OS !== 'web';

  const drawerOpen = useSidebarDrawer();
  const drawerProgress = useSidebarDrawerProgress();

  const [composerActive, setComposerActive] = useState(false);

  useEffect(() => {
    if (isFocused) setComposerActive(false);
  }, [isFocused]);

  const inputRef = useRef<TextInputInstance>(null);

  const closeKeyboard = () => {
    inputRef.current?.blur();

    if (Platform.OS !== 'web') {
      KeyboardController.dismiss();
    }

    Keyboard.dismiss();
  };

  const dismissComposer = () => {
    if (kb.get() > 0.05) tickHaptic();
    closeKeyboard();
  };

  const bottomPad = useAnimatedStyle(() => ({
    paddingBottom: interpolate(
      kb.get(),
      [0, 1],
      [composerBottomPad(insets.bottom), COMPOSER_KEYBOARD_PAD],
    ),
  }));

  const lockupCollapse = useAnimatedStyle(() => ({
    opacity: 1 - (nativeKeyboard ? kb.get() : 0),
    height: markHeight * (1 - (nativeKeyboard ? kb.get() : 0)),
  }));

  const heroGone = useSharedValue(0);

  const footerCollapse = useAnimatedStyle(() => {
    const keyboard = nativeKeyboard ? kb.get() : 0;
    const away = Math.max(keyboard, heroGone.get());

    return {
      opacity: (1 - keyboard) * (1 - heroGone.get()),
      height: 15 * (1 - away),
      marginTop: -12 * away,
    };
  });

  const jsHidden = pendingQuestion !== null || composerActive;
  const jsGone = useSharedValue(0);

  useEffect(() => {
    jsGone.set(
      withTiming(jsHidden ? 1 : 0, {
        duration: DURATION.state,
        easing: EASE_OUT,
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jsHidden]);

  const chipsGone = useDerivedValue(() => Math.max(jsGone.get(), kb.get()));
  const chipsHeight = useSharedValue(0);

  const chipsCollapse = useAnimatedStyle(() => {
    const gone = chipsGone.get();

    const style: {
      opacity: number;
      marginBottom: number;
      transform: { translateY: number }[];
      pointerEvents: 'none' | 'auto';
      height?: number;
    } = {
      opacity: 1 - gone,
      marginBottom: -12 * gone,
      transform: [{ translateY: 6 * gone }],
      pointerEvents: gone > 0.05 ? 'none' : 'auto',
    };

    if (gone > 0 && chipsHeight.get() > 0) {
      style.height = (1 - gone) * chipsHeight.get();
    }

    return style;
  });

  const linesFade = useAnimatedStyle(() => ({
    opacity: 1 - chipsGone.get(),
    pointerEvents:
      chipsGone.get() > 0.05 ? ('none' as const) : ('auto' as const),
  }));

  const reducedMotion = useReducedMotion();
  const asking = pendingQuestion !== null;

  useEffect(() => {
    heroGone.set(
      withTiming(asking ? 1 : 0, {
        duration: asking ? DURATION.exit : DURATION.enter,
        easing: EASE_OUT,
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asking]);

  const heroExit = useAnimatedStyle(() => ({
    opacity: 1 - heroGone.get(),
    transform: [{ translateY: reducedMotion ? 0 : -10 * heroGone.get() }],
  }));

  const heroFade = useAnimatedStyle(() => ({
    opacity: 1 - heroGone.get(),
  }));

  const stageHeight = useRef(0);
  const blockTop = useRef(0);
  const composerHeight = useRef(0);
  const [glideDistance, setGlideDistance] = useState(0);

  const measureGlide = React.useCallback(() => {
    if (pendingQuestion !== null) return;

    const measured =
      desktop &&
      stageHeight.current > 0 &&
      blockTop.current > 0 &&
      composerHeight.current > 0;

    const next = measured
      ? Math.max(
          0,
          Math.round(
            stageHeight.current -
              composerBottomPad(insets.bottom) -
              composerHeight.current -
              blockTop.current,
          ),
        )
      : 0;

    setGlideDistance((current) => (current === next ? current : next));
  }, [desktop, insets.bottom, pendingQuestion]);

  useEffect(() => {
    measureGlide();
  }, [measureGlide]);

  const glide = useSharedValue(0);

  useEffect(() => {
    glide.set(
      withSpring(asking ? 1 : 0, {
        ...SPRING.settle,
        reduceMotion: ReduceMotion.System,
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asking]);

  const glideDown = useAnimatedStyle(() => ({
    transform: [{ translateY: glide.get() * glideDistance }],
  }));

  const suggestedQuery = useListSuggestedQuestions({
    query: { queryKey: getListSuggestedQuestionsQueryKey() },
  });

  const askedAt = useRef(0);

  const createConversation = useCreateConversation({
    mutation: {
      onSuccess: (conversation, variables) => {
        queryClient.invalidateQueries({
          queryKey: getListConversationsQueryKey(),
        });

        const push = () =>
          router.push({
            pathname: '/chat/[id]',
            params: {
              id: conversation.id,
              q: variables.data.title ?? '',
            },
          });

        const seen = Date.now() - askedAt.current;

        if (seen >= MIN_EXIT_MS) push();
        else setTimeout(push, MIN_EXIT_MS - seen);
      },

      onError: (_error, variables) => {
        setPendingQuestion(null);
        setAskExit(false);

        const question = variables.data.title ?? '';

        toast.error('Gagal memulai pertanyaan', {
          detail: 'Periksa koneksi internet, kemudian coba kembali.',
          action: question
            ? {
                label: 'Coba lagi',
                onPress: () => ask(question),
              }
            : undefined,
        });
      },
    },
  });

  const ask = (question: string) => {
    if (pendingQuestion) return;

    closeKeyboard();
    askedAt.current = Date.now();
    setPendingQuestion(question);
    setAskExit(true);

    createConversation.mutate({
      data: { title: question },
    });
  };

  const questions = useMemo(
    () => (suggestedQuery.data ?? []).flatMap((topic) => topic.questions),
    [suggestedQuery.data],
  );

  const chipElements = questions.map((question) => (
    <SuggestionChip
      key={question}
      question={question}
      maxWidth={chipMax}
      onPress={ask}
    />
  ));

  const suggestionLines = questions.slice(0, 3).map((question) => (
    <SuggestionLine
      key={question}
      question={question}
      onPress={ask}
    />
  ));

  const suggestionsPending = suggestedQuery.isLoading;

  return (
    <EdgeSwipe
      progress={drawerProgress}
      span={SIDEBAR_WIDTH}
      onSettle={settleSidebarDrawer}
      enabled={!desktop && !drawerOpen}
    >
      <View style={styles.flex} {...screenLandmark}>
        {Platform.OS === 'web' && (
          <Head>
            <title>Majelis Ilmu Digital dan Bahsul Masail AI</title>
            <meta
              name="description"
              content="Majelis Ilmu Digital dan Bahsul Masail AI. Ruang belajar Islam, perpustakaan kitab kuning, Al-Qur'an, hadis, dan diskusi keilmuan."
            />
          </Head>
        )}

        {!desktop && (
          <Animated.View
            style={[
              styles.chrome,
              {
                top: insets.top + CHROME_TOP,
                left: gutter,
                right: gutter,
              },
              heroFade,
            ]}
            pointerEvents={asking ? 'none' : 'box-none'}
          >
            <GlassCircleButton
              onPress={openSidebarDrawer}
              accessibilityLabel="Menu"
              testID="menu-button"
            >
              <Feather
                name="menu"
                size={19}
                color={colors.foreground}
              />
            </GlassCircleButton>
          </Animated.View>
        )}

        <Animated.View style={[styles.flex, desktop && sidebarInset]}>
          <KeyboardAvoidingViewCompat
            style={[styles.flex, desktop && styles.stageDesktop]}
            onLayout={(e) => {
              stageHeight.current = e.nativeEvent.layout.height;
              measureGlide();
            }}
          >
            <Pressable
              style={[
                styles.hero,
                !desktop && {
                  paddingTop: insets.top + (shortWindow ? 12 : 24),
                  paddingBottom: Math.round(screenHeight * 0.1),
                },
                desktop && styles.heroDesktop,
              ]}
              onPress={dismissComposer}
              accessible={false}
              focusable={false}
            >
              <Animated.View
                style={[styles.heroInner, heroExit]}
                pointerEvents={desktop ? 'none' : 'box-none'}
              >
                {!desktop && markHeight > 0 && (
                  <Animated.View
                    style={[styles.brandLockup, lockupCollapse]}
                  >
                    <AnsariMarkSpin height={markHeight} />
                  </Animated.View>
                )}

                <Text
                  {...heading(1)}
                  style={[
                    styles.greeting,
                    !desktop &&
                      !shortWindow &&
                      size === 'compact' &&
                      styles.greetingCompact,
                    !desktop &&
                      !shortWindow &&
                      size === 'roomy' &&
                      styles.greetingRoomy,
                    desktop && styles.greetingDesktop,
                    { color: colors.greetingInk },
                  ]}
                >
                  Selamat Datang di Majelis Ilmu
                </Text>
              </Animated.View>
            </Pressable>

            <Animated.View
              style={[
                styles.bottom,
                desktop && styles.bottomDesktop,
                bottomPad,
                glideDown,
              ]}
              onLayout={(e) => {
                blockTop.current = e.nativeEvent.layout.y;
                measureGlide();
              }}
            >
              {!desktop &&
                (questions.length > 0 || suggestionsPending) && (
                  <Animated.View
                    style={[styles.chipsClip, chipsCollapse]}
                  >
                    <View
                      onLayout={(e) => {
                        chipsHeight.set(e.nativeEvent.layout.height);
                      }}
                    >
                      {suggestionsPending ? (
                        <Placeholder
                          style={[styles.chips, shelfPad]}
                          grace={700}
                        >
                          {CHIP_PLACEHOLDER_WIDTHS.map((width, index) => (
                            <View
                              key={index}
                              style={[
                                styles.chip,
                                chipMax,
                                styles.chipHeld,
                              ]}
                            >
                              <PlaceholderLine
                                width={width}
                                lineHeight={20}
                              />
                            </View>
                          ))}
                        </Placeholder>
                      ) : (
                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          style={PAN_X}
                          contentContainerStyle={[
                            styles.chips,
                            shelfPad,
                          ]}
                          keyboardShouldPersistTaps="handled"
                        >
                          {chipElements}
                        </ScrollView>
                      )}
                    </View>
                  </Animated.View>
                )}

              <View
                style={[
                  styles.inputBar,
                  !desktop && { paddingHorizontal: gutter },
                ]}
                onLayout={(e) => {
                  composerHeight.current = e.nativeEvent.layout.height;
                  measureGlide();
                }}
              >
                <ChatInput
                  onSend={ask}
                  sending={pendingQuestion !== null}
                  clearGlass={!asking}
                  placeholder={
                    asking ? 'Tanyakan pertanyaan lanjutan…' : undefined
                  }
                  shimmerSend
                  inputRef={inputRef}
                  onFocusChange={(focused) => {
                    if (Platform.OS === 'web') {
                      setComposerActive(focused);
                    }
                  }}
                />
              </View>

              {desktop &&
                (questions.length > 0 || suggestionsPending) && (
                  <Animated.View
                    style={[styles.lines, linesFade]}
                  >
                    {suggestionsPending ? (
                      <Placeholder style={styles.lines}>
                        {LINE_PLACEHOLDER_WIDTHS.map((width, index) => (
                          <View key={index} style={styles.line}>
                            <PlaceholderLine
                              width={width}
                              lineHeight={21}
                            />
                          </View>
                        ))}
                      </Placeholder>
                    ) : (
                      suggestionLines
                    )}
                  </Animated.View>
                )}

              {!desktop && (
                <Animated.View
                  style={[styles.footerWrap, footerCollapse]}
                >
                  <Text
                    style={[
                      styles.footer,
                      { color: colors.mutedForeground },
                    ]}
                  >
                    Periksa dan kaji jawaban bersama para ulama.
                  </Text>
                </Animated.View>
              )}
            </Animated.View>
          </KeyboardAvoidingViewCompat>
        </Animated.View>

        {asking && (
          <Animated.View
            style={[
              styles.liftLayer,
              desktop && sidebarInset,
              { top: threadContentTop(desktop, insets.top) },
            ]}
            pointerEvents="none"
          >
            <View
              style={[
                styles.lift,
                desktop && styles.liftDesktop,
                {
                  gap: desktop
                    ? THREAD_GAP.desktop
                    : THREAD_GAP.phone,
                  paddingHorizontal: desktop ? 16 : gutter,
                },
              ]}
            >
              <Animated.View entering={QUESTION_ENTER}>
                <AskedQuestion text={pendingQuestion ?? ''} />
              </Animated.View>
              <ThinkingLine />
            </View>
          </Animated.View>
        )}

        {desktop && (
          <Animated.View
            style={[styles.footerDesktop, sidebarEdge, heroFade]}
            pointerEvents="none"
          >
            <Text
              style={[
                styles.footer,
                { color: colors.mutedForeground },
              ]}
            >
              Periksa dan kaji jawaban bersama para ulama.
            </Text>
          </Animated.View>
        )}
      </View>
    </EdgeSwipe>
  );
}

const CHIP_FILL = 0.92;

function SuggestionChip({
  question,
  maxWidth,
  onPress,
}: {
  question: string;
  maxWidth: { maxWidth: number };
  onPress: (question: string) => void;
}) {
  const colors = useColors();
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);

  const lifted = hovered || pressed;

  return (
    <PressableScale
      onPress={() => onPress(question)}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      accessibilityRole="button"
      style={[
        styles.chip,
        maxWidth,
        {
          backgroundColor: withAlpha(
            lifted ? colors.card : colors.secondary,
            CHIP_FILL,
          ),
          boxShadow: `inset 0 1px 0 ${colors.glassLip}, inset 0 -1px 0 ${colors.shadowTintSoft}`,
        },
      ]}
    >
      <Text
        style={[
          styles.chipText,
          {
            color: lifted
              ? colors.strongForeground
              : colors.secondaryForeground,
          },
        ]}
        numberOfLines={2}
      >
        {question}
      </Text>
    </PressableScale>
  );
}

const CHIP_PLACEHOLDER_WIDTHS = [156, 198, 124] as const;

function SuggestionLine({
  question,
  onPress,
}: {
  question: string;
  onPress: (question: string) => void;
}) {
  const colors = useColors();
  const [hovered, setHovered] = useState(false);
  const ink = hovered ? colors.foreground : colors.mutedForeground;

  return (
    <PressableScale
      onPress={() => onPress(question)}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      accessibilityRole="button"
      style={styles.line}
    >
      <Text
        numberOfLines={1}
        style={[styles.lineText, { color: ink }]}
      >
        {question}
      </Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  stageDesktop: {
    justifyContent: 'center',
    paddingBottom: 56,
  },
  chrome: {
    position: 'absolute',
    left: 18,
    right: 18,
    zIndex: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  hero: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  heroDesktop: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 'auto',
    paddingBottom: 0,
    marginBottom: 22,
  },
  heroInner: {
    alignItems: 'center',
    gap: 0,
  },
  brandLockup: {
    alignItems: 'center',
    gap: 7,
  },
  greeting: {
    fontSize: 22,
    lineHeight: 30,
    fontFamily: fonts.prose,
    textAlign: 'center',
    paddingHorizontal: 24,
    marginTop: 15,
  },
  greetingCompact: {
    fontSize: 19,
    lineHeight: 26,
    paddingHorizontal: 16,
  },
  greetingRoomy: {
    fontSize: 24,
    lineHeight: 32,
    paddingHorizontal: 28,
  },
  greetingDesktop: {
    fontSize: 26,
    lineHeight: 34,
    marginTop: 18,
  },
  bottom: {
    gap: 12,
  },
  bottomDesktop: {
    width: '100%',
    maxWidth: READING_COLUMN,
    alignSelf: 'center',
    gap: 18,
  },
  chipsClip: {
    overflow: 'hidden',
  },
  chipHeld: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
  },
  chips: {
    gap: 10,
  },
  chip: {
    ...rounded(RADIUS.lg),
    minHeight: 44,
    paddingHorizontal: 16 + StyleSheet.hairlineWidth,
    paddingVertical: 12 + StyleSheet.hairlineWidth,
    justifyContent: 'center',
    cursor: 'pointer',
  },
  chipText: {
    fontSize: 14.5,
    lineHeight: 20,
    fontFamily: fonts.bodyMedium,
  },
  lines: {
    gap: 2,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 7,
    paddingLeft: 38,
    paddingRight: 16,
    cursor: 'pointer',
  },
  lineText: {
    flexShrink: 1,
    fontSize: 15,
    lineHeight: 21,
    fontFamily: fonts.body,
  },
  footerWrap: {
    overflow: 'hidden',
  },
  footerDesktop: {
    position: 'absolute',
    right: 0,
    bottom: 18,
    alignItems: 'center',
  },
  footer: {
    fontSize: 13,
    lineHeight: 16,
    fontFamily: fonts.body,
    textAlign: 'center',
  },
  inputBar: {
    paddingHorizontal: 16,
  },
  liftLayer: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  lift: {
    width: '100%',
  },
  liftDesktop: {
    maxWidth: READING_COLUMN,
  },
});

const LINE_PLACEHOLDER_WIDTHS = [268, 214, 302] as const;
