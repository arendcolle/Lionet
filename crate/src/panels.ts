export type PanelMode='all'|'current'|'hidden'|'hidden-current'

export function panelLayout(mode:PanelMode,list:boolean,hasResults:boolean,hasHistory:boolean){
 const results=hasResults&&(list||mode==='all'||mode==='current')
 const recent=hasHistory&&mode==='all'
 const stacked=!list&&results&&hasHistory
 const open=recent||(!list&&results)
 // The list is the primary view. Its toggle only controls the history column.
 const available=hasHistory||(!list&&hasResults)
 const toggle:PanelMode=list||!hasResults ? (open?'current':'all')
  :mode==='current'?'hidden-current':mode==='hidden-current'?'current':open?'hidden':'all'
 return {results,recent,stacked,open,available,toggle}
}
