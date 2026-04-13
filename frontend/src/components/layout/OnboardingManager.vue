<script setup lang="ts">
import '@/styles/onboarding.css'
import { onMounted, onBeforeUnmount } from 'vue'
import { useOnboardingTour } from '@/composables/useOnboardingTour'
import { useOnboardingStore } from '@/stores/onboarding'

const { replayTour } = useOnboardingTour({
  storageKey: 'admin_guide',
  autoStart: true
})

const onboardingStore = useOnboardingStore()

onMounted(() => {
  onboardingStore.setReplayCallback(replayTour)
})

onBeforeUnmount(() => {
  onboardingStore.setReplayCallback(null)
})
</script>
