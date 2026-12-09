const momentFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const timeFormat = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })

export const formatMoment = (isoDate: string): string => momentFormat.format(new Date(isoDate))

export const formatTime = (isoDate: string): string => timeFormat.format(new Date(isoDate))
