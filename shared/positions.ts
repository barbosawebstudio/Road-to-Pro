export const positions = ['CM','CB','CDM','CAM','ST','WINGER','FULLBACK','WB','WM','CF','SS','GK'] as const;
export type Position = typeof positions[number];
export const positionLabels: Record<Position, string> = { CM: 'Center midfielder', CB: 'Center back', CDM: 'Defensive midfielder', CAM: 'Attacking midfielder', ST: 'Striker', WINGER: 'Winger', FULLBACK: 'Fullback', WB: 'Wingback', WM: 'Wide midfielder', CF: 'Center forward', SS: 'Second striker', GK: 'Goalkeeper' };
export const positionSkills: Record<Position, {technical:string;tactical:string;speed:string}> = {
  CM:{technical:'scan before receiving, half-turn first touch, progressive passes',tactical:'third-man combinations and midfield switching decisions',speed:'repeat accelerations and changes of direction'},
  CB:{technical:'opening body shape, progressive distribution, first-time wall passes',tactical:'line control, covering angles, 1v1 jockey footwork',speed:'recovery sprints, lateral shuffles and backpedal-to-sprint'},
  CDM:{technical:'shoulder checks, press-resistant receiving, secure line-breaking passes',tactical:'screening passing lanes and defensive transitions',speed:'short-interval recovery runs and lateral acceleration'},
  CAM:{technical:'turns between lines, disguised passes, timed final-third touches',tactical:'finding pockets and third-man runs',speed:'explosive first steps and quick deceleration'},
  ST:{technical:'first touch to finish, wall-pass combinations, varied strike mechanics',tactical:'blind-side runs, hold-up movement, pressing triggers',speed:'short explosive runs and repeat sprints'},
  WINGER:{technical:'wide-area first touch, 1v1 move sequences and crossing technique',tactical:'wide overloads and inside-outside running decisions',speed:'repeat fast sprints and controlled cuts'},
  FULLBACK:{technical:'passing on the move, early crosses and defensive first touch',tactical:'overlap timing, back-post coverage, 1v1 channels',speed:'recovery sprints and repeated overlapping runs'},
  WB:{technical:'receive on the run and cross after an overlap',tactical:'choose an overlap or an underlap and recover to the back line',speed:'overlapping runs and recovery accelerations'},
  WM:{technical:'receive wide, combine inside and deliver a driven pass',tactical:'balance width with tracking the opposing fullback',speed:'wide pressing runs and repeated transitions'},
  CF:{technical:'shield the ball and lay off to a supporting runner',tactical:'drop between the lines or pin a center back',speed:'short check-away and spin movements'},
  SS:{technical:'receive in the pocket and combine with a target forward',tactical:'time a late run beyond the striker after a layoff',speed:'short accelerations into the second-ball space'},
  GK:{technical:'footwork, handling mechanics and distribution against a wall',tactical:'starting position, communication cues and angle setting',speed:'short keeper shuffles and safe lateral push-offs'},
};
