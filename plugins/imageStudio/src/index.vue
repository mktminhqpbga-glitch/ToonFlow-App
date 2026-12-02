<template><studioPlugin kind="image" :pageContext="pageContext" /></template>
<script setup lang="ts">
import studioPlugin from "@toonflow/node-shared/studioPlugin";
import type { StudioContext } from "@toonflow/node-shared/studioContext";
defineProps<{ pageContext?: StudioContext }>();
</script>
