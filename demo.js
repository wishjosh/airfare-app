import {today, airline} from './model.js'

export function example() {
  const day=today()
  const next=new Date(day.slice(0,7)+'-01T00:00Z')
  next.setUTCMonth(next.getUTCMonth()+1)
  const months=[day.slice(0,7),next.toISOString().slice(0,7)]
  const stamp=day+' '+new Date(Date.now()+32400000).toISOString().slice(11,16)
  const checks={'유류할증료':stamp,'가격':stamp,'환율':stamp}
  const id='tokyo', title='도쿄 가족 여행', depart='2032-04-10', back='2032-04-17'
  const config={trips:[{id,title,origin:'GMP',destination:'HND',city:'하네다',
    airlines:['JL','NH'],return_dates:{primary:back,flex:['2032-04-18']},
    parties:[{label:'가족',adults:2,children:1,depart:{primary:depart,flex:['2032-04-11']}}]}]}
  const charge=amount=>({currency:'KRW',amount,observed:day})
  const options=[['JL',948600,35800,17400,35800,838200],['NH',995400,39200,25300,31400,912000]]
    .map(([code,total,now,after,even,projected])=>({
      code,name:airline(code),total,primary:total,projected,current:charge(now),
      upcoming:charge(after),upcoming_mark:after,even,break_even:'편도 할증료가 '+even.toLocaleString('ko-KR')+'원보다 낮으면 지금 최저가보다 저렴합니다.',
      legs:[{party:'가족',size:3,depart,back,amount:total,observed:day,source:'직접 입력'}]
    }))
  const best={code:'JL',name:airline('JL'),total:948600}
  const app={schema:1,generated_at:new Date().toISOString(),checks,trips:[{
    id,title,route:'GMP → HND',status:'active',months,best,options,successes:checks,
    verdict:'다음 달까지 기다리기',reason:'일본항공의 다음 달 예상 총액은 지금보다 110,400원 저렴합니다. 기다리는 동안 운임이 오르거나 매진될 수 있습니다.',
    assumption:'기본 운임과 좌석이 그대로이고 왕복에 같은 할증료가 붙는다고 가정했습니다.'
  }]}
  const days=[983500,971300,971300,933100,951200,948600].map((JL,i)=>({
    day:today(Date.now()-(5-i)*86400000),totals:{JL,NH:[1057600,1023100,1041300,992300,983500,995400][i]}
  }))
  const history={schema:1,trips:{[id]:days},alerts:[{id,time:app.generated_at,
    text:'일본항공이 다음 달 편도 할증료를 발표했습니다. 다음 달까지 기다리면 더 저렴할 수 있습니다.'}]}
  return {config,app,history}
}
