// ───────────────────────── the campaign's story: acts, briefings, radio lines and what each job leaves behind
// Keyed by job name and merged into CAMP in buildings.js. A radio line is [when, who, what]. `when` is a number of
// seconds into the job, or an event: 'start', 'half' (half the time limit gone), 'T1'..'T4' (that many targets down),
// 'W3' (that wave begins), 'titan' (the titan arrives on a wave site), 'low' (you are badly hurt), 'win', 'lose'.

export const ACTS = [
  { from: 0, name: 'Act one. Honest work' },
  { from: 3, name: 'Act two. The Meridian contract' },
  { from: 7, name: 'Act three. What they kept below' },
  { from: 10, name: 'Act four. The long night' },
];

export const TALE = {
  'First contract': {
    story: 'Voss & Reyes Demolition is two people and a van. Mara Voss runs the radio and you, Reyes, swing the hammer. The Meridian Group wants an old tower off its land by the end of the week, and it has paid in advance.',
    radio: [
      ['start', 'Voss', 'Radio check. Take the corner columns first, then get clear of it.'],
      [22, 'Voss', 'Meridian paid up front. Nobody pays up front.'],
      ['half', 'Voss', 'Half your time is gone. Plant charges low and set them off together.'],
      ['win', 'Voss', 'Down in one piece. I am sending the invoice before they change their minds.'],
      ['lose', 'Voss', 'Out of time. They will let us try again, they have no one else.'],
    ],
    after: 'Meridian has two more buildings on the same land.',
  },
  'Clean drop': {
    story: 'Three towers in a row, and Meridian only wants the middle one gone. The neighbours stay standing or the firm pays for them.',
    radio: [
      ['start', 'Voss', 'Middle one only. Cut it so it drops straight down.'],
      [30, 'Voss', 'I asked what was in these towers. They said storage and changed the subject.'],
      ['win', 'Voss', 'Straight down. That is the job nobody else would take.'],
      ['lose', 'Voss', 'That was one of the ones we were keeping. I will ring the insurer.'],
    ],
    after: 'The third job is the strange one. Meridian wants its own office gone.',
  },
  'Rush job': {
    story: 'Meridian wants its own office block flat by noon, before the inspectors arrive. Voss has stopped asking why a company flattens its own records room.',
    radio: [
      ['start', 'Voss', 'The clock is running. Men were carrying boxes out of there all night.'],
      ['half', 'Voss', 'Half the time gone. Go for the ground floor columns.'],
      ['win', 'Voss', 'Flat. And there is an army truck parked at our gate.'],
      ['lose', 'Voss', 'The inspectors are here and half of it is still standing. Again, quickly.'],
    ],
    after: 'The army has questions about Meridian, and about the three buildings you just erased for it.',
  },
  'Strike': {
    story: 'Colonel Hale does not arrest you. He hires you. Meridian has been building weapons in the desert, and nobody knows better how its buildings come apart than the two people who have just taken three of them down.',
    radio: [
      ['start', 'Hale', 'Bunker, radar, fuel depot. The launchers will lock on to you, so use your flares.'],
      ['T1', 'Voss', 'One down. I am on the army radio now, apparently.'],
      ['T2', 'Hale', 'Two. One more and the base is blind and dry.'],
      ['low', 'Voss', 'You are taking hits. Break off and come round again.'],
      ['win', 'Hale', 'The base is out. Welcome to the contract, Reyes.'],
      ['lose', 'Hale', 'We lost you over the target. Get back up there.'],
    ],
    after: 'In a hangar at the wrecked base stood a machine nine metres tall, with the keys still in it.',
  },
  'Rampage': {
    story: 'Meridian calls the machine the frame. Hale calls it evidence. Voss calls it yours. What is left of the base has to be flattened before a Meridian column arrives to take it back.',
    radio: [
      ['start', 'Voss', 'It is walking. Do not ask me how the hands work, just hit things.'],
      ['half', 'Hale', 'Their column is half way here.'],
      ['win', 'Hale', 'Nothing left for them to salvage. Good.'],
      ['lose', 'Hale', 'The column is at the gate and the base still stands. Go again.'],
    ],
    after: 'Meridian keeps its real fortress further out in the desert.',
  },
  'Stronghold': {
    story: 'A citadel, hangars, a fuel depot and a radar, behind walls and eight gun towers. Hale wants the stronghold taken apart from the air and finished on the ground.',
    radio: [
      ['start', 'Hale', 'Four targets. The towers will fill the sky. Kill the mounts, or drop the towers under them.'],
      ['T1', 'Voss', 'One. The flak is coming from the corners.'],
      ['T2', 'Hale', 'Half way.'],
      ['T3', 'Voss', 'Three. One left.'],
      ['low', 'Voss', 'You are being shot to pieces. Flares, then roll.'],
      ['win', 'Voss', 'It is done. The files from the citadel keep using one word. Atlas.'],
      ['lose', 'Hale', 'The stronghold is still standing. Again.'],
    ],
    after: 'The files mention Atlas, and something kept asleep under the city.',
  },
  'Last stand': {
    story: 'Meridian still has an army, and it knows where Hale keeps his headquarters. Eight waves are on the road: infantry, trucks, then tanks. You have a few minutes and a pile of building supplies.',
    radio: [
      ['start', 'Hale', 'Hold the headquarters. Build walls and gun posts with what you earn.'],
      ['W2', 'Voss', 'They come from a different side each time. Watch the edges.'],
      ['W4', 'Voss', 'Half way. The tanks are next.'],
      ['W8', 'Hale', 'Last wave. This is everything they have left.'],
      ['low', 'Voss', 'Get behind a wall and catch your breath.'],
      ['win', 'Hale', 'The line held. Meridian is finished as an army.'],
      ['lose', 'Hale', 'Headquarters is gone. We fall back and do it again.'],
    ],
    after: 'The last order Meridian sent before it went quiet was two words. Open Atlas.',
  },
  'Titan': {
    story: 'Atlas was not a file. It was a thing kept asleep under the city, and somebody has woken it. It is taller than the buildings it is walking through.',
    radio: [
      ['start', 'Voss', 'It is in the business district. Rockets and the big guns. You can take the jet.'],
      [8, 'Voss', 'Go for the head or a leg. Take one off and the whole thing comes down.'],
      [25, 'Hale', 'Every block it flattens is a block we emptied an hour ago. Mostly.'],
      [40, 'Voss', 'It turns towards whatever hurt it last. Use that.'],
      ['win', 'Voss', 'It is down. There is grey dust coming off it like smoke. Do not breathe it.'],
      ['lose', 'Hale', 'Half the city is gone. Pull back.'],
    ],
    after: 'The dust drifted east on the wind, towards the desert outposts.',
  },
  'Quarantine': {
    story: 'The outpost that breathed the grey dust went silent for a day. Then its dead got up. The army has sealed the gates with you inside, because somebody has to hold it until morning.',
    radio: [
      ['start', 'Hale', 'The gates stay shut until it is over. Traps and fire pits are cheap. Use them.'],
      ['W3', 'Voss', 'They do not stop when you hit them in the body. The head, or fire.'],
      ['W5', 'Voss', 'More of them every time. Spend what you have.'],
      ['W8', 'Hale', 'Last wave.'],
      ['low', 'Voss', 'You are bitten and bleeding. Keep moving.'],
      ['win', 'Voss', 'The gates are opening. The same dust has been falling on the city since yesterday.'],
      ['lose', 'Hale', 'We have lost the outpost. Again, from the top.'],
    ],
    after: 'Before anybody could count the dead, the ground under the metropolis began to move.',
  },
  'Skyline': {
    story: 'There was a second one. It came up through the metropolis at rush hour. Hale has one jet left, and one pilot who knows how buildings fall.',
    radio: [
      ['start', 'Hale', 'Stay fast and stay high. Its beam will reach you.'],
      [15, 'Voss', 'Same as the last one. The head or a leg.'],
      [40, 'Voss', 'Every tower it walks through is a tower we do not get back. Be quick.'],
      ['half', 'Hale', 'Two minutes. Keep hitting it.'],
      ['low', 'Voss', 'The jet is coming apart. If you lose it, finish the thing on foot.'],
      ['win', 'Hale', 'Second titan down. More dust. The whole city is going grey.'],
      ['lose', 'Voss', 'Out of time, and it is still walking. Go round again.'],
    ],
    after: 'By nightfall the city was dead, and walking.',
  },
  'The long night': {
    story: 'A squad is dug in at a camp on the south edge of the dead city. In the old Meridian quarantine fortress to the north, three sirens are calling every corpse in the district. Hold for ten waves, or go and silence them.',
    radio: [
      ['start', 'Ruiz', 'Sergeant Ruiz. Three of us with you, three more out in the streets somewhere.'],
      ['W3', 'Ruiz', 'If one of us goes down, stand over us a moment and we will get up.'],
      ['T1', 'Ruiz', 'One siren down. It is thinning out already.'],
      ['T2', 'Voss', 'Two. The fortress guns shoot the dead as well as you. Let them.'],
      ['T3', 'Voss', 'All three. Whatever they were calling is coming now.'],
      ['W5', 'Ruiz', 'Half way through the night.'],
      ['titan', 'Voss', 'That is a third one. Of course there is a third one.'],
      ['low', 'Ruiz', 'Fall back to the camp, we will cover you.'],
      ['win', 'Ruiz', 'The sun is coming up. We are still here.'],
      ['lose', 'Voss', 'Reyes? Reyes. Answer me.'],
    ],
    after: 'The night is over. The fortress is not. Hale has had the frame brought up to the camp.',
  },
  'Daybreak': {
    story: 'First light. The Meridian frame is fuelled and standing at the camp gate. Walk it north, break the sirens for good, and kill whatever answers them. After that there is nothing left of Meridian but rubble, which is your trade.',
    radio: [
      ['start', 'Voss', 'Last job. Nine metres tall and nobody to bill.'],
      ['T1', 'Hale', 'One siren. The fortress guns cannot hurt the frame much. Walk through them.'],
      ['T3', 'Hale', 'The sirens are gone. Something big is moving under the citadel.'],
      ['titan', 'Voss', 'There it is. Hit it until it stops.'],
      ['low', 'Voss', 'The frame is coming apart. Finish it.'],
      ['win', 'Voss', 'It is down. It is all down. Come home, I will put the kettle on.'],
      ['lose', 'Voss', 'The frame is down. We rebuild it and go again.'],
    ],
    after: 'Meridian is rubble and the dead are quiet. Voss & Reyes Demolition has one van, one war machine and no unpaid invoices. That is the end of the story. Skirmish and the activities are there for whatever you want to knock down next.',
  },
};
