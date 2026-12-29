<script setup lang="ts">
import BackButton from '../components/BackButton.vue'
import { useRouter } from 'vue-router'
import PasswordPanel from '../components/PasswordPanel.vue'
const router = useRouter()
</script>
<template><header class="page-header subpage-header"><BackButton @click="router.push('/settings')" /><h1>隐私与密码锁</h1></header><PasswordPanel /></template>
