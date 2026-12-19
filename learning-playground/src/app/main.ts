/**
 * Learning Playground — Main entry point.
 *
 * "The app adapts cognitive difficulty upward while keeping
 * physical interaction and emotional feedback preschool-safe."
 */

import { renderGarden, destroyGarden, renderLinkedPicnicAdventure, renderMathGardenMenu } from '../modules/addition-garden/GardenScene';
import { renderBearTakeaway, destroyBearTakeaway } from '../modules/addition-garden/BearTakeaway';
import { destroyLinkedPicnic } from '../modules/addition-garden/LinkedPicnic';
import { destroyHungryWorm, renderHungryWorm } from '../modules/hungry-worm/HungryWorm';
import { destroyLearningRunner, renderLearningRunner } from '../modules/learning-runner/LearningRunner';
import '../styles/base.css';
import '../styles/child-ui.css';
import '../styles/parent-ui.css';

import { initRouter } from './router';
import type { Route } from './router';
import { createSessionId, SessionTimer } from './session';
import { registerActivity, getActivity } from '../core/activity-registry';
import { appendEvent, getEvents } from '../core/event-log';
import { deriveArtGallery } from '../core/art-gallery';
import {
  createParentGateState,
  getParentGatePhrase,
  shouldRequireParentGate,
  unlockParentGate,
} from '../core/parent-gate';
import { AudioService } from '../core/audio';
import { SpeechService } from '../core/speech';
import { VoicePackSpeech } from '../core/voice-pack';
import type { VoiceManifest } from '../core/voice-lines';
import emmaVoiceManifest from '../content/voice/emma-voice-manifest.json';
import taraVoiceManifest from '../content/voice/tara-voice-manifest.json';
import dadVoiceManifest from '../content/voice/dad-voice-manifest.json';
import { StorageService } from '../core/storage';
import { applyParentApprovedDifficulty } from '../core/parent-difficulty-application';
import type { LearningActivity } from '../types/activity';
import type { ActivityAttemptEvent } from '../types/events';
import { renderHomeScreen, destroyHomeScreen } from '../modules/home/HomeScreen';
import {
  renderStoryStage,
  destroyStoryStage,
} from '../modules/story-stage/StoryStageActivity';
import { renderParentPanel, destroyParentPanel } from '../modules/parent-panel/ParentPanel';
import { renderParentGate, destroyParentGate } from '../modules/parent-gate/ParentGate';
import {
  renderTapChoiceActivity,
  destroyTapChoiceActivity,
} from '../modules/tap-choice/TapChoiceActivity';
import {
  renderColoringActivity,
  destroyColoringActivity,
} from '../modules/coloring-book/ColoringActivity';
import {
  renderVideoVault,
  destroyVideoVault,
} from '../modules/video-vault/VideoVault';
import type { VideoVaultManifest } from '../modules/video-vault/video-vault.types';
import {
  renderKennedisOrdersActivity,
  destroyKennedisOrdersActivity,
} from '../modules/kennedis-orders/KennedisOrdersActivity';
import {
  renderPhonicsMatchActivity,
  destroyPhonicsMatchActivity,
} from '../modules/phonics-match/PhonicsMatchActivity';
import {
  renderWordBuilderActivity,
  destroyWordBuilderActivity,
} from '../modules/phonics-match/WordBuilderActivity';
import {
  renderBearArtStudioActivity,
  destroyBearArtStudioActivity,
} from '../modules/bear-art-studio/BearArtStudioActivity';
import {
  renderNumberTrainActivity,
  destroyNumberTrainActivity,
} from '../modules/number-train/NumberTrainActivity';
import { APPROVED_ACTIVITIES } from '../content/activity-catalog';
import familySafeVideos from '../content/videos/family-safe-videos.v1.json';

for (const activity of APPROVED_ACTIVITIES) {
  registerActivity(activity as LearningActivity);
}

// — Services —
const storage = new StorageService();
const settings = storage.getSettings();
// The Emma voice pack speaks known lines from local recorded clips; anything
// unpacked (or a parent-chosen device voice) goes through speech synthesis.
const speech = new VoicePackSpeech(new SpeechService(settings.speech_enabled), [
  taraVoiceManifest as unknown as VoiceManifest,
  emmaVoiceManifest as unknown as VoiceManifest,
  dadVoiceManifest as unknown as VoiceManifest,
]);
speech.setVoiceURI(settings.speech_voice_uri);
const audio = new AudioService(settings.sound_enabled);
const sessionId = createSessionId();
const childId = 'local-child';
const sessionTimer = new SessionTimer(settings.session_limit_minutes);
const parentGateState = createParentGateState();

// — App container —
const app = document.getElementById('app')!;

// — Session timer —
sessionTimer.onLimitReached(() => {
  speech.speak("Time for a break! You did great today.");
});
sessionTimer.start();

// — Route handler —
function handleRoute(route: Route): void {
  // Destroy existing views
  destroyGarden();
  destroyHungryWorm();
  destroyLearningRunner();
  destroyBearTakeaway();
  destroyLinkedPicnic();
  destroyHomeScreen();
  destroyParentGate();
  destroyParentPanel();
  destroyTapChoiceActivity();
  destroyColoringActivity();
  destroyBearArtStudioActivity();
  destroyStoryStage();
  destroyVideoVault();
  destroyKennedisOrdersActivity();
  destroyPhonicsMatchActivity();
  destroyWordBuilderActivity();
  destroyNumberTrainActivity();
  app.innerHTML = '';

  switch (route.view) {
    case 'home':
      renderHomeScreen(app, speech);
      break;
    case 'hungry-worm':
      renderHungryWorm(app, audio);
      break;
    case 'learning-runner':
      renderLearningRunner(app, speech, audio, () => sessionTimer.limitReached());
      break;
    case 'math':
      renderMathGardenMenu(app, speech);
      break;
    case 'garden':
      renderGarden(app, speech);
      break;
    case 'garden-takeaway':
      renderBearTakeaway(app, speech);
      break;
    case 'garden-linked-picnic':
      renderLinkedPicnicAdventure(app, speech);
      break;
    case 'garden-picnic-order':
      renderLinkedPicnicAdventure(app, speech, 'picnic-order');
      break;
    case 'parent': {
      const parentGateSettings = storage.getSettings();
      if (shouldRequireParentGate({
        routeView: route.view,
        settings: parentGateSettings,
        state: parentGateState,
      })) {
        renderParentGate(app, {
          challengePhrase: getParentGatePhrase(parentGateSettings),
          onUnlock: () => {
            unlockParentGate(parentGateState);
            destroyParentGate();
            app.innerHTML = '';
            renderParentPanel(app, storage, { childId, sessionId, speech });
          },
          onCancel: () => {
            window.location.hash = '#home';
          },
        });
        break;
      }
      renderParentPanel(app, storage, { childId, sessionId, speech });
      break;
    }
    case 'story-stage':
      // Story Stage is deliberately outside the activity/evidence system:
      // it takes speech + the parent-owned narration mode and can emit no
      // attempt events. Anything unexpected in storage plays narrated.
      renderStoryStage(app, {
        speech,
        storyMode:
          storage.getSettings().story_mode === 'together' ? 'together' : 'narrated',
        // The §21 non-evaluative story record — a separate local store,
        // never the attempt-event log.
        history: {
          append: (record) => storage.appendStoryHistory(record),
        },
      });
      break;
    case 'activity':
      renderActivityRoute(route.activityId);
      break;
  }
}

initRouter(handleRoute);

function renderActivityRoute(activityId: string): void {
  const activity = getActivity(activityId);

  if (!activity) {
    renderComingSoon();
    return;
  }

  const appliedDifficulty = applyParentApprovedDifficulty(
    activity,
    storage.getParentDifficultyOverrides()
  );
  const runtimeActivity = appliedDifficulty.activity;

  if (runtimeActivity.interaction_model === 'color_fill') {
    renderColoringActivity(app, {
      activity: runtimeActivity,
      childId,
      sessionId,
      speech,
      audio,
      onEvent: handleActivityEvent,
    });
    return;
  }

  if (runtimeActivity.interaction_model === 'watch_then_do') {
    renderVideoVault(app, {
      activity: runtimeActivity,
      childId,
      sessionId,
      speech,
      videoManifest: familySafeVideos as VideoVaultManifest,
      onEvent: handleActivityEvent,
    });
    return;
  }

  if (
    runtimeActivity.interaction_model === 'tap_then_place' &&
    runtimeActivity.content.game === 'kennedis-orders'
  ) {
    renderKennedisOrdersActivity(app, {
      activity: runtimeActivity,
      childId,
      sessionId,
      speech,
      audio,
      onEvent: handleActivityEvent,
      history: {
        list: () => storage.getCafeOrderHistory(),
        append: (record) => storage.appendCafeOrderHistory(record),
      },
    });
    return;
  }

  // Bear Art Studio (art) — the dedicated Art game runtime, keyed by its
  // game id exactly like Bear Cafe above.
  if (
    runtimeActivity.interaction_model === 'tap_then_place' &&
    runtimeActivity.content.game === 'bear-art-studio'
  ) {
    renderBearArtStudioActivity(app, {
      activity: runtimeActivity,
      childId,
      sessionId,
      speech,
      audio,
      onEvent: handleActivityEvent,
      gallery: deriveArtGallery(getEvents()),
    });
    return;
  }

  // Number Train (math) — the dedicated Math game runtime, keyed by its game
  // id exactly like Bear Cafe above; both are tap_then_place.
  if (
    runtimeActivity.interaction_model === 'tap_then_place' &&
    runtimeActivity.content.game === 'number-train'
  ) {
    renderNumberTrainActivity(app, {
      activity: runtimeActivity,
      childId,
      sessionId,
      speech,
      audio,
      tripHistory: {
        list: () => storage.getTrainTripHistory(),
        append: (record) => storage.appendTrainTripHistory(record),
      },
      onEvent: handleActivityEvent,
    });
    return;
  }

  // Word builder (phonics) — tap letter tiles into slots. Bear Cafe (also
  // tap_then_place) is matched first above by its game id.
  if (
    runtimeActivity.interaction_model === 'tap_then_place' &&
    runtimeActivity.domain === 'phonics'
  ) {
    renderWordBuilderActivity(app, {
      activity: runtimeActivity,
      parentGuidance: appliedDifficulty.appliedGuidance,
      childId,
      sessionId,
      speech,
      audio,
      onEvent: handleActivityEvent,
    });
    return;
  }

  // Word game (phonics) has its own runtime; Math/Shapes tap_to_match stay on
  // the generic tap-choice grid below.
  if (
    runtimeActivity.interaction_model === 'tap_to_match' &&
    runtimeActivity.domain === 'phonics'
  ) {
    renderPhonicsMatchActivity(app, {
      activity: runtimeActivity,
      parentGuidance: appliedDifficulty.appliedGuidance,
      childId,
      sessionId,
      speech,
      audio,
      onEvent: handleActivityEvent,
    });
    return;
  }

  renderTapChoiceActivity(app, {
    activity: runtimeActivity,
    parentGuidance: appliedDifficulty.appliedGuidance,
    childId,
    sessionId,
    speech,
    audio,
    onEvent: handleActivityEvent,
  });
}

function handleActivityEvent(event: ActivityAttemptEvent): void {
  const stored = appendEvent(event);
  if (!stored) return;

  storage.updateProgressFromEvents(childId, getEvents());
}

function renderComingSoon(): void {
  const container = document.createElement('div');
  container.className = 'child-container activity-screen';

  const title = document.createElement('h1');
  title.className = 'activity-title';
  title.textContent = 'Coming soon';
  container.appendChild(title);

  const homeButton = document.createElement('button');
  homeButton.className = 'child-button';
  homeButton.type = 'button';
  homeButton.textContent = 'Home';
  homeButton.addEventListener('click', () => {
    window.location.hash = '#home';
  });
  container.appendChild(homeButton);

  app.appendChild(container);
}
