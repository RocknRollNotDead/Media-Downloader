// "auto": the backend runs on the same machine that served this page
const configured: string = import.meta.env.VITE_API_URL
const address: string = configured === 'auto' ? `http://${window.location.hostname}:8080` : configured
export const api: string = `${address}/api/v1`

export const supportedSites: string[] = [
    "YouTube",
    "Facebook",
    "Instagram",
    "Twitter / X",
    "TikTok",
]