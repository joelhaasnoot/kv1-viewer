// KV1 (TMI8 Koppelvlak 1, v8.3.0.2) table and field reference.
// Field names are normalised: upper case, non-alphanumerics stripped.
// Order follows the spec; it is used to repair headers that are missing columns.
(function () {
  const KV1 = (window.KV1 = window.KV1 || {});

  const H = ['RECORDTYPE', 'VERSIONNUMBER', 'IMPLICITEXPLICIT', 'DATAOWNERCODE'];

  KV1.SCHEMA = {
    ORUN: {
      title: 'Organizational Unit',
      desc: 'A set of journeys with the same validity. Holds at least one complete line; each line belongs to one ORUN.',
      fields: [...H, 'ORGANIZATIONALUNITCODE', 'NAME', 'ORGANIZATIONALUNITTYPE', 'DESCRIPTION'],
    },
    USRSTOP: {
      title: 'User Stop Point',
      desc: 'A stop (or other timed point, e.g. a bridge) in the operator’s planning system.',
      fields: [...H, 'USERSTOPCODE', 'TIMINGPOINTCODE', 'GETIN', 'GETOUT', 'TIMINGPOINT', 'NAME', 'TOWN',
        'USERSTOPAREACODE', 'STOPSIDECODE', 'ROADSIDEEQDATAOWNERCODE', 'ROADSIDEEQUNITNUMBER',
        'MINIMALSTOPTIME', 'STOPSIDELENGTH', 'DESCRIPTION', 'USERSTOPTYPE', 'QUAYCODE'],
    },
    USRSTAR: {
      title: 'User Stop Area',
      desc: 'A group of stops that share a name for passengers, e.g. a bus station or both sides of the street.',
      fields: [...H, 'USERSTOPAREACODE', 'NAME', 'TOWN', 'ROADSIDEEQDATAOWNERCODE', 'ROADSIDEEQUNITNUMBER', 'DESCRIPTION'],
    },
    TILI: {
      title: 'Timing Link',
      desc: 'Logical connection between two consecutive stops/timing points of a journey pattern.',
      fields: [...H, 'USERSTOPCODEBEGIN', 'USERSTOPCODEEND', 'MINIMALDRIVETIME', 'DESCRIPTION'],
    },
    LINK: {
      title: 'Link',
      desc: 'Physical route connection between two stops, with its road distance per transport type.',
      fields: [...H, 'USERSTOPCODEBEGIN', 'USERSTOPCODEEND', 'VALIDFROM', 'DISTANCE', 'DESCRIPTION', 'TRANSPORTTYPE'],
    },
    LINE: {
      title: 'Line',
      desc: 'A set of routes/journey patterns known to the public under one number.',
      fields: [...H, 'LINEPLANNINGNUMBER', 'LINEPUBLICNUMBER', 'LINENAME', 'LINEVETAGNUMBER', 'DESCRIPTION',
        'TRANSPORTTYPE', 'LINEICON', 'LINECOLOR', 'LINETEXTCOLOR'],
    },
    DEST: {
      title: 'Destination',
      desc: 'Destination text shown to passengers, including via/detail destinations.',
      fields: [...H, 'DESTCODE', 'DESTNAMEFULL', 'DESTNAMEMAIN', 'DESTNAMEDETAIL', 'RELEVANTDESTNAMEDETAIL',
        'DESTNAMEMAIN21', 'DESTNAMEDETAIL21', 'DESTNAMEMAIN19', 'DESTNAMEDETAIL19', 'DESTNAMEMAIN16',
        'DESTNAMEDETAIL16', 'DESTICON', 'DESTCOLOR', 'DESTTEXTCOLOR'],
    },
    JOPA: {
      title: 'Journey Pattern',
      desc: 'A route from first to last stop as an ordered list of stops and links.',
      fields: [...H, 'LINEPLANNINGNUMBER', 'JOURNEYPATTERNCODE', 'JOURNEYPATTERNTYPE', 'DIRECTION', 'DESCRIPTION'],
    },
    CONFINREL: {
      title: 'Concession Financer Relation',
      desc: 'Smallest unit (usually a lot/perceel) recorded for a concession and its financer.',
      fields: [...H, 'CONFINRELCODE', 'CONCESSIONAREACODE', 'FINANCERCODE'],
    },
    CONAREA: {
      title: 'Concession Area',
      desc: 'Concession (area).',
      fields: [...H, 'CONCESSIONAREACODE', 'DESCRIPTION'],
    },
    FINANCER: {
      title: 'Financer',
      desc: 'Financer of a concession lot (optional table).',
      fields: [...H, 'FINANCERCODE', 'DESCRIPTION'],
    },
    JOPATILI: {
      title: 'Journey Pattern Timing Link',
      desc: 'The links that make up a journey pattern, with destination, public line number and boarding flags per link.',
      fields: [...H, 'LINEPLANNINGNUMBER', 'JOURNEYPATTERNCODE', 'TIMINGLINKORDER', 'USERSTOPCODEBEGIN',
        'USERSTOPCODEEND', 'CONFINRELCODE', 'DESTCODE', 'DEPRECATED', 'ISTIMINGSTOP', 'DISPLAYPUBLICLINE',
        'PRODUCTFORMULATYPE', 'GETIN', 'GETOUT', 'SHOWFLEXIBLETRIP', 'LINEDESTICON', 'LINEDESTCOLOR', 'LINEDESTTEXTCOLOR'],
    },
    POINT: {
      title: 'Point',
      desc: 'Smallest referable location. Stops have PointType SP (PointCode = UserStopCode); route shape points are PL, activation points AG/AV.',
      fields: [...H, 'POINTCODE', 'VALIDFROM', 'POINTTYPE', 'COORDINATESYSTEMTYPE', 'LOCATIONXEW', 'LOCATIONYNS',
        'LOCATIONZ', 'DESCRIPTION'],
    },
    POOL: {
      title: 'Point on Link',
      desc: 'Points that describe the geographic path of a link, ordered by distance from the start of the link.',
      fields: [...H, 'USERSTOPCODEBEGIN', 'USERSTOPCODEEND', 'LINKVALIDFROM', 'POINTDATAOWNERCODE', 'POINTCODE',
        'DISTANCESINCESTARTOFLINK', 'SEGMENTSPEED', 'LOCALPOINTSPEED', 'DESCRIPTION', 'TRANSPORTTYPE'],
    },
    SCHEDVERS: {
      title: 'Schedule Version',
      desc: 'A timetable package for an organisational unit per day type (“schedules and passing times” variant).',
      fields: [...H, 'ORGANIZATIONALUNITCODE', 'SCHEDULECODE', 'SCHEDULETYPECODE', 'VALIDFROM', 'VALIDTHRU', 'DESCRIPTION'],
    },
    PUJOPASS: {
      title: 'Public Journey Passing Times',
      desc: 'Arrival and departure time of a public journey at every stop. All passes of one journey refer to the same journey pattern.',
      fields: [...H, 'ORGANIZATIONALUNITCODE', 'SCHEDULECODE', 'SCHEDULETYPECODE', 'LINEPLANNINGNUMBER',
        'JOURNEYNUMBER', 'STOPORDER', 'JOURNEYPATTERNCODE', 'USERSTOPCODE', 'TARGETARRIVALTIME',
        'TARGETDEPARTURETIME', 'WHEELCHAIRACCESSIBLE', 'DATAOWNERISOPERATOR', 'PLANNEDMONITORED',
        'PRODUCTFORMULATYPE', 'SHOWFLEXIBLETRIP'],
    },
    OPERDAY: {
      title: 'Operating Day',
      desc: 'Operational calendar: which schedule version is valid per day per organisational unit.',
      fields: [...H, 'ORGANIZATIONALUNITCODE', 'SCHEDULECODE', 'SCHEDULETYPECODE', 'VALIDDATE', 'DESCRIPTION'],
    },
    ORUNORUN: {
      title: 'Higher Organizational Unit',
      desc: 'Parent/child relation between organisational units, e.g. to record validity at a higher level.',
      fields: [...H, 'ORGANIZATIONALUNITCODEPARENT', 'ORGANIZATIONALUNITCODECHILD', 'VALIDFROM'],
    },
    ICON: {
      title: 'Icon',
      desc: 'Images referred to from DEST, LINE and JOPATILI.',
      fields: [...H, 'ICONNUMBER', 'ICONURI'],
    },
    NOTICE: {
      title: 'Notice',
      desc: 'Reusable explanatory text, e.g. contact details for demand-responsive transport.',
      fields: [...H, 'NOTICECODE', 'NOTICECONTENT'],
    },
    NTCASSGNM: {
      title: 'Notice Assignment',
      desc: 'Assigns a notice to a line, journey pattern, stop within a pattern or journey.',
      fields: [...H, 'NOTICECODE', 'ASSIGNEDOBJECT', 'TIMETABLEVERSIONCODE', 'ORGANIZATIONALUNITCODE', 'SCHEDULECODE',
        'SCHEDULETYPECODE', 'PERIODGROUPCODE', 'SPECIFICDAYCODE', 'DAYTYPE', 'LINEPLANNINGNUMBER', 'JOURNEYNUMBER',
        'STOPORDER', 'JOURNEYPATTERNCODE', 'TIMINGLINKORDER', 'USERSTOPCODE'],
    },
    TIMDEMGRP: {
      title: 'Time Demand Group',
      desc: 'A set of run times from stop to stop for a journey pattern (“validities and time demand groups” variant).',
      fields: [...H, 'LINEPLANNINGNUMBER', 'JOURNEYPATTERNCODE', 'TIMEDEMANDGROUPCODE'],
    },
    TIMDEMRNT: {
      title: 'Time Demand Group Run Time',
      desc: 'Run time per timing link of a journey pattern for a time demand group.',
      fields: [...H, 'LINEPLANNINGNUMBER', 'JOURNEYPATTERNCODE', 'TIMEDEMANDGROUPCODE', 'TIMINGLINKORDER',
        'USERSTOPCODEBEGIN', 'USERSTOPCODEEND', 'TOTALDRIVETIME', 'DRIVETIME', 'EXPECTEDDELAY', 'LAYOVERTIME',
        'STOPWAITTIME', 'MINIMUMSTOPTIME'],
    },
    PEGR: {
      title: 'Period Group',
      desc: 'A ‘homogeneous period’ of the year in which the timetable has the same structure.',
      fields: [...H, 'PERIODGROUPCODE', 'DESCRIPTION'],
    },
    SPECDAY: {
      title: 'Specific Day',
      desc: 'A day with a different service level than the normal day of the week. There is always a NORMAL record.',
      fields: [...H, 'SPECIFICDAYCODE', 'NAME', 'DESCRIPTION'],
    },
    TIVE: {
      title: 'Timetable Version',
      desc: 'Bundles the planned journeys of an organisational unit for a period group and specific day.',
      fields: [...H, 'ORGANIZATIONALUNITCODE', 'TIMETABLEVERSIONCODE', 'PERIODGROUPCODE', 'SPECIFICDAYCODE',
        'VALIDFROM', 'TIMETABLEVERSIONTYPE', 'VALIDTHRU', 'DESCRIPTION'],
    },
    PUJO: {
      title: 'Public Journey',
      desc: 'A journey with its departure time; passing times follow from its time demand group (TIMDEMRNT).',
      fields: [...H, 'TIMETABLEVERSIONCODE', 'ORGANIZATIONALUNITCODE', 'PERIODGROUPCODE', 'SPECIFICDAYCODE', 'DAYTYPE',
        'LINEPLANNINGNUMBER', 'JOURNEYNUMBER', 'TIMEDEMANDGROUPCODE', 'JOURNEYPATTERNCODE', 'DEPARTURETIME',
        'WHEELCHAIRACCESSIBLE', 'DATAOWNERISOPERATOR', 'PLANNEDMONITORED', 'PRODUCTFORMULATYPE', 'SHOWFLEXIBLETRIP'],
    },
    PEGRVAL: {
      title: 'Period Group Validity',
      desc: 'Date ranges in which a period group is valid for an organisational unit.',
      fields: [...H, 'ORGANIZATIONALUNITCODE', 'PERIODGROUPCODE', 'VALIDFROM', 'VALIDTHRU'],
    },
    EXCOPDAY: {
      title: 'Exceptional Operating Day',
      desc: 'Dates that run as another day type, specific day or period group (e.g. holidays run as Sunday).',
      fields: [...H, 'ORGANIZATIONALUNITCODE', 'VALIDDATE', 'DAYTYPEASON', 'SPECIFICDAYCODE', 'PERIODGROUPCODE', 'DESCRIPTION'],
    },
  };

  // Field descriptions (shared across tables unless overridden as TABLE.FIELD).
  KV1.FIELD_DESC = {
    RECORDTYPE: 'Record type (table name).',
    VERSIONNUMBER: 'Record version, always 1.',
    IMPLICITEXPLICIT: 'Always I (implicit).',
    DATAOWNERCODE: 'Data owner / operator code (enumeration E1).',
    ORGANIZATIONALUNITCODE: 'Organisational unit (ORUN) code.',
    ORGANIZATIONALUNITTYPE: 'ORUN type (ORUNTYPE), e.g. LINE.',
    NAME: 'Name.',
    TOWN: 'Town / place name.',
    DESCRIPTION: 'Free text description.',
    USERSTOPCODE: 'Stop number in the operator’s domain.',
    TIMINGPOINTCODE: 'Stop number in the integrator’s domain, initially equal to UserStopCode.',
    GETIN: 'Boolean: stop can be used to board.',
    GETOUT: 'Boolean: stop can be used to alight.',
    TIMINGPOINT: 'Deprecated, always N.',
    DEPRECATED: 'No longer used.',
    USERSTOPAREACODE: 'Stop area this stop belongs to.',
    STOPSIDECODE: 'Platform letter/indication; "-" when not applicable.',
    ROADSIDEEQDATAOWNERCODE: 'No longer used.',
    ROADSIDEEQUNITNUMBER: 'No longer used.',
    MINIMALSTOPTIME: 'Minimal dwell time for boarding/alighting [seconds].',
    STOPSIDELENGTH: 'Length of the platform.',
    USERSTOPTYPE: 'Kind of stop (USRSTOPTYPE), e.g. PASSENGER.',
    QUAYCODE: 'Nationally unique stop (quay) code.',
    USERSTOPCODEBEGIN: 'Stop number where the link begins.',
    USERSTOPCODEEND: 'Stop number where the link ends.',
    MINIMALDRIVETIME: 'Minimal drive time [seconds].',
    VALIDFROM: '[YYYY-MM-DD] Start date.',
    'LINK.VALIDFROM': '[YYYY-MM-DD] Deprecated in 8.3; start date of the physical link.',
    'POINT.VALIDFROM': '[YYYY-MM-DD] Deprecated in 8.3.',
    LINKVALIDFROM: '[YYYY-MM-DD] ValidFrom of the LINK this point belongs to (deprecated in 8.3).',
    DISTANCE: 'Length of the link [metres].',
    TRANSPORTTYPE: 'Mode (enumeration E9): BUS, TRAM, METRO, TRAIN, BOAT.',
    LINEPLANNINGNUMBER: 'System line number, unique within the data owner.',
    LINEPUBLICNUMBER: 'Public line number, including S/N indications.',
    LINENAME: 'Line name.',
    LINEVETAGNUMBER: 'Line number used in VETAG/KAR [0–399].',
    LINEICON: 'Reference to ICON table.',
    LINECOLOR: 'Background colour RRGGBB.',
    LINETEXTCOLOR: 'Text colour RRGGBB.',
    DESTCODE: 'Destination code.',
    DESTNAMEFULL: 'Full destination (main + detail/via).',
    DESTNAMEMAIN: 'Main / intermediate destination.',
    DESTNAMEDETAIL: 'Detail or via destination.',
    RELEVANTDESTNAMEDETAIL: 'Boolean: always show DestNameDetail (e.g. important via).',
    JOURNEYPATTERNCODE: 'Journey pattern code.',
    JOURNEYPATTERNTYPE: 'JOPATYPE, e.g. SRVC (service).',
    DIRECTION: 'Direction [1, 2, A, B].',
    CONFINRELCODE: 'Concession financer relation / lot code.',
    CONCESSIONAREACODE: 'Concession code.',
    FINANCERCODE: 'Financer code.',
    TIMINGLINKORDER: 'Order of the link within the journey pattern.',
    ISTIMINGSTOP: 'Boolean: begin stop of the link is a timing stop (no early departure).',
    DISPLAYPUBLICLINE: 'Public line number to show from the begin stop, when it differs from the line’s.',
    PRODUCTFORMULATYPE: 'Product formula (enumeration E10).',
    SHOWFLEXIBLETRIP: 'E21: TRUE, FALSE or REALTIME.',
    POINTCODE: 'Point code. For stops equal to UserStopCode.',
    POINTTYPE: 'POINTTYPE: SP stop, PL shape point, AG/AV activation point.',
    COORDINATESYSTEMTYPE: 'Coordinate system, only RD (Rijksdriehoek) allowed.',
    LOCATIONXEW: 'RD X in metres.',
    LOCATIONYNS: 'RD Y in metres.',
    LOCATIONZ: 'Height.',
    POINTDATAOWNERCODE: 'Owner of the point (road authority for KAR points).',
    DISTANCESINCESTARTOFLINK: 'Distance from the start of the link [metres].',
    SEGMENTSPEED: 'Cruising speed from previous point [m/s].',
    LOCALPOINTSPEED: 'Comfort speed at this point [m/s].',
    SCHEDULECODE: 'Schedule code; unique within the ORUN with ScheduleTypeCode.',
    SCHEDULETYPECODE: 'Schedule (day) type, e.g. WE weekday, ZA Saturday, ZO Sunday.',
    VALIDTHRU: '[YYYY-MM-DD] End date.',
    JOURNEYNUMBER: 'Journey number [0–999999].',
    STOPORDER: 'Order of the stop within the journey.',
    TARGETARRIVALTIME: 'HH:MM:SS planned arrival; may be empty at the first stop. Can exceed 24:00.',
    TARGETDEPARTURETIME: 'HH:MM:SS planned departure; may be empty at the last stop. Can exceed 24:00.',
    WHEELCHAIRACCESSIBLE: 'E3: ACCESSIBLE, NOTACCESSIBLE or UNKNOWN.',
    DATAOWNERISOPERATOR: 'Boolean: journey is operated by the data owner (matters for KV6 matching).',
    PLANNEDMONITORED: 'Boolean: real-time information is expected for this journey.',
    VALIDDATE: '[YYYY-MM-DD] Date on which this schedule version is valid.',
    'EXCOPDAY.VALIDDATE': 'Date (+ time) the exception applies to [YYYYMMDDThh:mm:ssTZD].',
    ORGANIZATIONALUNITCODEPARENT: 'Parent (higher) organisational unit.',
    ORGANIZATIONALUNITCODECHILD: 'Child (lower) organisational unit.',
    ICONNUMBER: 'Icon number referred to from other tables.',
    ICONURI: 'Absolute URI of the image.',
    NOTICECODE: 'Notice identifier.',
    NOTICECONTENT: 'Notice text.',
    ASSIGNEDOBJECT: 'Object type the notice is assigned to (NOTICEASSIGNMENTTYPE).',
    TIMEDEMANDGROUPCODE: 'Time demand group (rijtijdgroep) code.',
    TOTALDRIVETIME: 'Departure at end stop minus departure at begin stop [seconds].',
    DRIVETIME: 'Arrival at end stop minus departure at begin stop [seconds].',
    EXPECTEDDELAY: 'Expected delay on the link [seconds].',
    LAYOVERTIME: 'Slack/margin on the link [seconds].',
    STOPWAITTIME: 'Planned wait at the end stop (departure minus arrival) [seconds].',
    MINIMUMSTOPTIME: 'Minimal dwell at the end stop [seconds].',
    PERIODGROUPCODE: 'Period group code.',
    SPECIFICDAYCODE: 'Specific day code, default NORMAL.',
    TIMETABLEVERSIONCODE: 'Timetable version code.',
    TIMETABLEVERSIONTYPE: 'Timetable version type, PUBT.',
    DAYTYPE: 'Days of the week as 7 positions [0|1][0|2]…[0|7] for Mon–Sun, e.g. 1234500 = Mon–Fri.',
    DAYTYPEASON: 'The day type this date runs as, e.g. 0000007 = as a Sunday.',
    DEPARTURETIME: 'HH:MM:SS departure from the first stop.',
  };

  // Header names seen in the wild that differ from the spec.
  KV1.FIELD_ALIASES = {
    USERSTOPBEGINCODE: 'USERSTOPCODEBEGIN',
    USRSTOPBEGINCODE: 'USERSTOPCODEBEGIN',
    USERSTOPCODEENDCODE: 'USERSTOPCODEEND',
    USERSTOPENDCODE: 'USERSTOPCODEEND',
    USRSTOPENDCODE: 'USERSTOPCODEEND',
    DINSTANCESINCESTARTOFLINK: 'DISTANCESINCESTARTOFLINK',
    'POOL.VALIDFROM': 'LINKVALIDFROM',
  };

  KV1.normField = function (table, name) {
    const n = String(name).toUpperCase().replace(/[^A-Z0-9]/g, '');
    return KV1.FIELD_ALIASES[table + '.' + n] || KV1.FIELD_ALIASES[n] || n;
  };

  KV1.fieldDesc = function (table, field) {
    return KV1.FIELD_DESC[table + '.' + field] || KV1.FIELD_DESC[field] || '';
  };

  KV1.TRANSPORT = {
    BUS: { label: 'Bus', color: '#1f6fd1' },
    TRAM: { label: 'Tram', color: '#d1342b' },
    METRO: { label: 'Metro', color: '#7a3fc4' },
    BOAT: { label: 'Ferry', color: '#0f8f86' },
    TRAIN: { label: 'Train', color: '#c98a00' },
  };

  // "1234500" -> "Mon–Fri", "0000007" -> "Sun", "1030507" -> "Mon, Wed, Fri, Sun"
  KV1.dayMaskLabel = function (mask) {
    const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    if (!/^[0-7]{7}$/.test(mask || '')) {
      return mask || '';
    }
    const on = names.map((_, i) => mask[i] !== '0');
    const parts = [];
    for (let i = 0; i < 7; i++) {
      if (!on[i]) {
        continue;
      }
      let k = i;
      while (k + 1 < 7 && on[k + 1]) {
        k++;
      }
      parts.push(k - i >= 2 ? names[i] + '–' + names[k] : k === i ? names[i] : names[i] + ', ' + names[k]);
      i = k;
    }
    return parts.join(', ') || 'never';
  };

  KV1.DAYTYPES = {
    WE: 'Weekday', MA: 'Monday', DI: 'Tuesday', WO: 'Wednesday', DO: 'Thursday',
    VR: 'Friday', ZA: 'Saturday', ZO: 'Sunday',
  };
})();
