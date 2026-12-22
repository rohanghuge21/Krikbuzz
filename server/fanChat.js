const fans = [
  'Priya Nair', 'Sam Wilson', 'Arjun Mehta', 'Maya Shah',
  'Oliver Chen', 'Neha Rao', 'Aiden Clark', 'Kabir Das',
];

// Curated reactions use only the simulated delivery, never fan text or model calls.
export function demoReaction(b, previous) {
  if (!b.ended && !b.wicket && b.runs < 4 && b.seq % 2 !== 0) return;
  if (previous && !previous.sample &&
      Date.parse(b.created_at) - Date.parse(previous.created_at) < 10000) return;

  const batter = b.batsman.split(' ').at(-1);
  const bowler = b.bowler.split(' ').at(-1);
  const score = b.total_runs + '/' + b.total_wickets;
  let options;
  if (b.ended) {
    if (b.innings === 1) options = ['India need ' + (b.total_runs + 1) + '. Who’s backing the chase?'];
    else if (b.total_runs >= b.target) options = ['India get there! What a finish 🇮🇳'];
    else if (b.total_runs === b.target - 1) options = ['Scores level! A tie at ' + b.total_runs + ' each 🤯'];
    else options = ['Australia defend ' + (b.target - 1) + '! 🇦🇺'];
  } else if (b.wicket) {
    options = [bowler + ' gets ' + batter + '! Huge moment 🔥', 'There goes ' + batter + ' 😮 ' + score + ' now.'];
  } else if (b.wide) {
    options = ['A wide! That’s a gift from ' + bowler + '.', 'One extra and another ball to come 👀'];
  } else if (b.no_ball) {
    options = ['Free hit coming! Go big, ' + batter + ' 🙌', 'No-ball from ' + bowler + '! Who’s calling a six next?'];
  } else if (b.runs === 6) {
    options = ['SIX! ' + batter + ' you beauty 🚀', 'That’s six for ' + batter + '! 🔥', 'Six more! Look at that score now, ' + score];
  } else if (b.runs === 4) {
    options = ['Four more for ' + batter + ' 👏', 'That boundary takes them to ' + score + '!', 'Love watching ' + batter + ' find the rope 🏏'];
  } else if (b.ball === 6) {
    options = ['What did you predict for that over? It went for ' + b.over_runs + '.', score + ' after ' + b.over + ' overs. Who’s ahead?'];
  } else if (b.runs === 0) {
    options = ['Nice dot, ' + bowler + ' 👏', 'No run there. Can ' + bowler + ' build some pressure?', 'Come on ' + batter + ', find the gap!'];
  } else {
    options = [
      b.runs === 1 ? 'Keep rotating the strike, ' + batter + '!' : 'Good running for ' + b.runs + ' there 👏',
      'Who’s backing ' + b.scoreboard.batting + ' at ' + score + '?',
      b.target ? (b.target - b.total_runs) + ' needed off ' + (120 - b.legal_balls) + '. Still watching? 👀'
        : 'What total would you be happy with from ' + score + '?',
      'Anyone else hoping for a six this over? 🏏',
    ];
  }
  const available = options.filter((line) => line !== previous?.text);
  const names = fans.filter((name) => name !== previous?.user_name);
  return {
    name: names[Math.floor(Math.random() * names.length)],
    text: available[Math.floor(Math.random() * available.length)] ?? options[0],
  };
}
