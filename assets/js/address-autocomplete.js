/**
 * AddressNest: Google Places (New) suggestions for the
 * street address field on the WooCommerce Checkout block and classic checkout.
 *
 * Google is only loaded when a customer starts typing an address.
 */
( function () {
	'use strict';

	var cfg = window.f64aaConfig;
	if ( ! cfg || ! cfg.key || ! document.addEventListener ) {
		return;
	}

	var LOG = '[AddressNest] ';
	var MIN_CHARS = 3;
	var MAX_RESULTS = 5;

	// Countries that write the house number after the street name.
	var NUMBER_AFTER_STREET = [ 'AR', 'AT', 'BA', 'BE', 'BG', 'BR', 'CH', 'CL', 'CO', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'GR', 'HR', 'HU', 'IL', 'IS', 'IT', 'LT', 'LU', 'LV', 'MX', 'NL', 'NO', 'PE', 'PL', 'PT', 'RO', 'RS', 'RU', 'SE', 'SI', 'SK', 'TR', 'UA', 'UY' ];

	// Countries where Google's second-level area is the city and "sublocality" is a neighbourhood.
	var CITY_IS_AREA_2 = [ 'BR', 'ID' ];

	// Google region names that differ from WooCommerce's state names (normalised name => state code).
	var STATE_ALIASES = {
		CO: { bogota: 'CO-DC', bogotadc: 'CO-DC' },
		// Google often returns no region for Greek cities, so the city is matched instead.
		GR: { athina: 'I', athens: 'I', thessaloniki: 'B' },
		ID: { daerahkhususibukotajakarta: 'JK', jakarta: 'JK' },
		TH: { krungthepmahanakhon: 'TH-10', bangkok: 'TH-10' },
	};

	var s = {
		input: null,
		info: null,
		box: null,
		list: null,
		msg: null,
		items: [],
		active: -1,
		token: null,
		timer: null,
		seq: 0,
		filling: false,
		disabled: false,
		places: null,
		filledUnit: { billing: '', shipping: '' }, // Apartment/unit text we filled last time.
	};

	function warn( m ) {
		if ( window.console && console.warn ) {
			console.warn( LOG + m );
		}
	}

	function disable( m ) {
		if ( ! s.disabled ) {
			s.disabled = true;
			hide();
			warn( m );
		}
	}

	// Google calls this when the API key is invalid or not allowed on this site.
	var prevAuthFailure = window.gm_authFailure;
	window.gm_authFailure = function () {
		disable( 'Google rejected the API key. Check the key, its website restrictions, and that Places API (New) is enabled.' );
		if ( typeof prevAuthFailure === 'function' ) {
			prevAuthFailure();
		}
	};

	/* ---------- Which inputs ---------- */

	// Classic: billing_address_1. Checkout block: billing-address_1.
	function fieldInfo( el ) {
		if ( ! el || el.tagName !== 'INPUT' || ! el.id ) {
			return null;
		}
		// Extra inputs registered through the f64aa_script_config filter: { id: { type, block } }.
		if ( cfg.extraFields && cfg.extraFields[ el.id ] ) {
			return cfg.extraFields[ el.id ];
		}
		var m = /^(billing|shipping)([_-])address_1$/.exec( el.id );
		if ( ! m || cfg.types.indexOf( m[ 1 ] ) === -1 ) {
			return null;
		}
		return { type: m[ 1 ], block: m[ 2 ] === '-' };
	}

	/* ---------- Loading Google ---------- */

	var loading = null;
	function loadPlaces() {
		if ( loading ) {
			return loading;
		}
		loading = new Promise( function ( resolve, reject ) {
			if ( window.google && google.maps && google.maps.importLibrary ) {
				resolve();
				return;
			}
			var cb = '__f64aaMapsReady';
			window[ cb ] = function () {
				resolve();
			};
			var tag = document.createElement( 'script' );
			tag.src =
				'https://maps.googleapis.com/maps/api/js?key=' +
				encodeURIComponent( cfg.key ) +
				'&loading=async&v=weekly&callback=' +
				cb +
				( cfg.language ? '&language=' + encodeURIComponent( cfg.language ) : '' );
			tag.async = true;
			tag.onerror = function () {
				reject( new Error( 'Google Maps could not be loaded.' ) );
			};
			document.head.appendChild( tag );
		} )
			.then( function () {
				return google.maps.importLibrary( 'places' );
			} )
			.then( function ( lib ) {
				if ( ! lib || ! lib.AutocompleteSuggestion ) {
					throw new Error( 'Places API (New) is not available for this key.' );
				}
				s.places = lib;
				return lib;
			} );
		loading.catch( function ( e ) {
			disable( e && e.message ? e.message : String( e ) );
		} );
		return loading;
	}

	/* ---------- Dropdown ---------- */

	function ensureBox() {
		if ( s.box ) {
			return;
		}
		s.box = document.createElement( 'div' );
		s.box.className = 'f64aa-dropdown';
		s.box.hidden = true;

		s.list = document.createElement( 'ul' );
		s.list.id = 'f64aa-listbox';
		s.list.setAttribute( 'role', 'listbox' );
		s.list.setAttribute( 'aria-label', cfg.i18n.suggestions );

		// Google requires "Google Maps" attribution, unmodified and untranslated,
		// when suggestions are shown without a Google map.
		var foot = document.createElement( 'div' );
		foot.className = 'f64aa-attribution';
		foot.setAttribute( 'translate', 'no' );
		foot.textContent = 'Google Maps';

		s.box.appendChild( s.list );
		s.box.appendChild( foot );
		document.body.appendChild( s.box );

		s.msg = document.createElement( 'div' );
		s.msg.className = 'f64aa-message';
		s.msg.setAttribute( 'role', 'status' );
		s.msg.hidden = true;
		document.body.appendChild( s.msg );

		// Keep focus in the input while clicking a suggestion.
		s.box.addEventListener( 'mousedown', function ( e ) {
			e.preventDefault();
		} );
		s.list.addEventListener( 'click', function ( e ) {
			var li = e.target.closest ? e.target.closest( 'li[data-index]' ) : null;
			if ( li ) {
				choose( parseInt( li.getAttribute( 'data-index' ), 10 ) );
			}
		} );
		window.addEventListener( 'resize', position );
		window.addEventListener( 'scroll', position, true );
	}

	function place( el ) {
		if ( ! s.input ) {
			return;
		}
		var r = s.input.getBoundingClientRect();
		el.style.left = r.left + window.pageXOffset + 'px';
		el.style.top = r.bottom + window.pageYOffset + 2 + 'px';
		el.style.width = r.width + 'px';
	}

	function position() {
		if ( s.box && ! s.box.hidden ) {
			place( s.box );
		}
		if ( s.msg && ! s.msg.hidden ) {
			place( s.msg );
		}
	}

	function setAria( input ) {
		input.setAttribute( 'role', 'combobox' );
		input.setAttribute( 'aria-autocomplete', 'list' );
		input.setAttribute( 'aria-controls', 'f64aa-listbox' );
		input.setAttribute( 'aria-expanded', 'false' );
	}

	function show() {
		hideMessage();
		s.box.hidden = false;
		position();
		if ( s.input ) {
			s.input.setAttribute( 'aria-expanded', 'true' );
		}
	}

	function hide() {
		if ( s.box ) {
			s.box.hidden = true;
		}
		s.items = [];
		s.active = -1;
		if ( s.input ) {
			s.input.setAttribute( 'aria-expanded', 'false' );
			s.input.removeAttribute( 'aria-activedescendant' );
		}
	}

	function showMessage( text ) {
		ensureBox();
		s.msg.textContent = text;
		s.msg.hidden = false;
		position();
		clearTimeout( s.msgTimer );
		s.msgTimer = setTimeout( hideMessage, 5000 );
	}

	function hideMessage() {
		if ( s.msg ) {
			s.msg.hidden = true;
		}
	}

	function text( t ) {
		if ( ! t ) {
			return '';
		}
		return typeof t.text === 'string' ? t.text : String( t );
	}

	function render( suggestions ) {
		ensureBox();
		s.items = suggestions;
		s.active = -1;
		s.list.textContent = '';
		if ( ! suggestions.length ) {
			hide();
			return;
		}
		suggestions.forEach( function ( sug, i ) {
			var p = sug.placePrediction;
			var li = document.createElement( 'li' );
			li.id = 'f64aa-option-' + i;
			li.setAttribute( 'role', 'option' );
			li.setAttribute( 'aria-selected', 'false' );
			li.setAttribute( 'data-index', String( i ) );

			var main = document.createElement( 'span' );
			main.className = 'f64aa-main';
			main.textContent = text( p.mainText ) || text( p.text );
			li.appendChild( main );

			var second = text( p.secondaryText );
			if ( second ) {
				var sec = document.createElement( 'span' );
				sec.className = 'f64aa-secondary';
				sec.textContent = second;
				li.appendChild( sec );
			}
			s.list.appendChild( li );
		} );
		show();
	}

	function move( step ) {
		var n = s.items.length;
		if ( ! n ) {
			return;
		}
		s.active = ( s.active + step + n ) % n;
		Array.prototype.forEach.call( s.list.children, function ( li, i ) {
			li.setAttribute( 'aria-selected', i === s.active ? 'true' : 'false' );
		} );
		s.input.setAttribute( 'aria-activedescendant', 'f64aa-option-' + s.active );
	}

	/* ---------- Searching ---------- */

	function search( query ) {
		var seq = ++s.seq;
		var type = s.info.type;
		loadPlaces()
			.then( function ( lib ) {
				if ( ! s.token ) {
					s.token = new lib.AutocompleteSessionToken();
				}
				var req = { input: query, sessionToken: s.token };
				var regions = cfg.regions && cfg.regions[ type ];
				if ( regions && regions.length ) {
					req.includedRegionCodes = regions;
				}
				if ( cfg.primaryTypes && cfg.primaryTypes.length ) {
					req.includedPrimaryTypes = cfg.primaryTypes;
				}
				if ( cfg.language ) {
					req.language = cfg.language;
				}
				emit( 'f64aa:request', { request: req, type: type, input: s.input } );
				return lib.AutocompleteSuggestion.fetchAutocompleteSuggestions( req );
			} )
			.then( function ( res ) {
				if ( seq !== s.seq || s.disabled ) {
					return;
				}
				var list = ( ( res && res.suggestions ) || [] ).filter( function ( x ) {
					return x && x.placePrediction;
				} );
				render( list.slice( 0, MAX_RESULTS ) );
			} )
			.catch( function ( e ) {
				if ( seq === s.seq ) {
					hide();
				}
				if ( ! s.disabled ) {
					warn( e && e.message ? e.message : String( e ) );
				}
			} );
	}

	function choose( i ) {
		var sug = s.items[ i ];
		if ( ! sug ) {
			return;
		}
		var input = s.input;
		var info = s.info;
		var fallback = text( sug.placePrediction.mainText );
		hide();
		s.seq++;

		var pl = sug.placePrediction.toPlace();
		pl.fetchFields( { fields: cfg.placeFields && cfg.placeFields.length ? cfg.placeFields : [ 'addressComponents' ] } )
			.then( function () {
				s.token = null; // The session ends when a place is picked.
				var addr = parse( pl.addressComponents || [], fallback );
				if ( addr ) {
					addr.place = pl;
					fill( input, info, addr );
				}
			} )
			.catch( function ( e ) {
				warn( e && e.message ? e.message : String( e ) );
			} );
	}

	/* ---------- Turning Google's answer into WooCommerce fields ---------- */

	function parse( components, fallback ) {
		var c = {};
		components.forEach( function ( comp ) {
			( comp.types || [] ).forEach( function ( t ) {
				if ( ! c[ t ] ) {
					c[ t ] = { long: comp.longText || '', short: comp.shortText || '' };
				}
			} );
		} );
		if ( ! c.country ) {
			return null;
		}
		var country = c.country.short.toUpperCase();
		var num = c.street_number ? c.street_number.long : '';
		var route = c.route ? c.route.long : '';
		var street;
		if ( route && num ) {
			street = NUMBER_AFTER_STREET.indexOf( country ) !== -1 ? route + ' ' + num : num + ' ' + route;
		} else if ( fallback && /\d/.test( fallback ) && ( ! route || norm( fallback ).indexOf( norm( route ) ) !== -1 || ( c.route.short && norm( fallback ).indexOf( norm( c.route.short ) ) !== -1 ) ) ) {
			// Google gave no house number (or no street, as in Japan), but the suggestion the
			// customer picked shows one, for example "301 Front Street West": keep that text.
			street = fallback;
		} else {
			street = route || ( c.premise && c.premise.long ) || fallback || '';
		}
		var city = c.locality || c.postal_town;
		if ( ! city && CITY_IS_AREA_2.indexOf( country ) !== -1 ) {
			city = c.administrative_area_level_2;
		}
		if ( ! city && 'KR' === country ) {
			city = c.administrative_area_level_1; // Seoul, Busan, etc. are first-level areas.
		}
		city = city || c.sublocality_level_1 || c.sublocality || c.administrative_area_level_3 || c.administrative_area_level_2 || c.neighborhood;

		// Regions to match against the store's states. Some places (Budapest, for example)
		// come back without a region, so the city is tried as well.
		var areas = [ c.administrative_area_level_1, c.administrative_area_level_2 ].filter( Boolean );
		if ( ! c.administrative_area_level_1 && c.locality ) {
			areas.push( c.locality );
		}

		return {
			components: c,
			country: country,
			address_1: street,
			address_2: c.subpremise ? c.subpremise.long : '',
			city: city ? city.long : '',
			postcode: c.postal_code ? c.postal_code.long : '',
			areas: areas,
		};
	}

	function norm( v ) {
		v = String( v || '' ).toLowerCase();
		if ( v.normalize ) {
			v = v.normalize( 'NFD' ).replace( /[̀-ͯ]/g, '' );
		}
		return v.replace( /[^a-z0-9]/g, '' );
	}

	function decodeEntities( v ) {
		var t = document.createElement( 'textarea' );
		t.innerHTML = v;
		return t.value;
	}

	// The store's state list for a country: { code: name }.
	// Checkout block country settings: { CC: { allowBilling, allowShipping, states, locale } }.
	function countryData() {
		var data = null;
		if ( window.wc && wc.wcSettings && wc.wcSettings.getSetting ) {
			data = wc.wcSettings.getSetting( 'countryData', null );
		}
		if ( ! data && window.wcSettings && window.wcSettings.countryData ) {
			data = window.wcSettings.countryData;
		}
		return data;
	}

	function statesFor( country ) {
		var data = countryData();
		if ( data && data[ country ] ) {
			return data[ country ].states || {};
		}
		var p = window.wc_country_select_params;
		if ( p && p.countries ) {
			try {
				var all = typeof p.countries === 'string' ? JSON.parse( p.countries.replace( /&quot;/g, '"' ) ) : p.countries;
				return all[ country ] || {};
			} catch ( e ) {}
		}
		return {};
	}

	// Match Google's region to a WooCommerce state code, by code or by name.
	function matchState( country, areas ) {
		var states = statesFor( country );
		var codes = Object.keys( states );
		if ( ! codes.length ) {
			return '';
		}
		var aliases = STATE_ALIASES[ country ] || {};
		for ( var a = 0; a < areas.length; a++ ) {
			var shortN = norm( areas[ a ].short );
			var longN = norm( areas[ a ].long );
			var alias = aliases[ longN ] || aliases[ shortN ];
			if ( alias && states[ alias ] ) {
				return alias;
			}
			var best = '';
			var bestLen = 0;
			for ( var i = 0; i < codes.length; i++ ) {
				var code = codes[ i ];
				var name = norm( decodeEntities( states[ code ] ) );
				var codeN = norm( code );
				// Some countries use ISO codes with a country prefix, for example "DE-BY" for Google's "BY".
				var bareN = norm( code.replace( new RegExp( '^' + country + '-', 'i' ), '' ) );
				if ( ( shortN && ( codeN === shortN || bareN === shortN ) ) || name === longN || name === shortN ) {
					return code;
				}
				// "County Dublin" vs "Dublin".
				if ( name.length > 3 && ( longN.indexOf( name ) !== -1 || name.indexOf( longN ) !== -1 ) && name.length > bestLen ) {
					best = code;
					bestLen = name.length;
				}
			}
			if ( best ) {
				return best;
			}
		}
		return '';
	}

	// WooCommerce's address format for a country (labels, hidden/required fields).
	function localeFor( country ) {
		var data = countryData();
		if ( data && data[ country ] && data[ country ].locale ) {
			return data[ country ].locale;
		}
		var p = window.wc_address_i18n_params;
		if ( p && p.locale ) {
			try {
				var all = typeof p.locale === 'string' ? JSON.parse( p.locale.replace( /&quot;/g, '"' ) ) : p.locale;
				return all[ country ] || {};
			} catch ( e ) {}
		}
		return {};
	}

	// State code from the store's list, or free text where the store uses a text field.
	function stateFor( addr ) {
		var code = matchState( addr.country, addr.areas );
		if ( code ) {
			return code;
		}
		var locale = localeFor( addr.country );
		if ( Object.keys( statesFor( addr.country ) ).length || ( locale.state && locale.state.hidden ) ) {
			return '';
		}
		// The UK's first-level regions are England, Scotland, etc.; the County field wants the county.
		var area = addr.country === 'GB' ? addr.components.administrative_area_level_2 : addr.areas[ 0 ];
		return area ? area.long : '';
	}

	// Extensions listen on document. Event detail objects can be changed in place.
	function emit( name, detail, cancelable ) {
		var ev;
		try {
			ev = new CustomEvent( name, { detail: detail, cancelable: !! cancelable } );
		} catch ( e ) {
			return true;
		}
		return document.dispatchEvent( ev );
	}

	function fill( input, info, addr ) {
		// Let extensions adjust or validate the address, or handle filling themselves.
		if ( ! emit( 'f64aa:address', { address: addr, type: info.type, block: info.block, input: input }, true ) ) {
			return;
		}
		addr.state = stateFor( addr );

		s.filling = true;
		var ok;
		try {
			ok = info.block ? fillBlock( info.type, addr ) : fillClassic( info.type, addr );
		} finally {
			s.filling = false;
		}
		if ( ok === false ) {
			s.input = input;
			showMessage( cfg.i18n.notSold );
			return;
		}
		if ( input && document.body.contains( input ) ) {
			input.focus();
		}
		emit( 'f64aa:filled', { address: addr, type: info.type, block: info.block, input: input } );
	}

	// New apartment/unit value, or null to leave the field alone. A value the
	// customer typed is kept; one this plugin filled for an earlier pick is cleared.
	function unitValue( type, current, found ) {
		var prev = s.filledUnit[ type ];
		s.filledUnit[ type ] = found || '';
		if ( found ) {
			return found;
		}
		return current && current === prev ? '' : null;
	}

	function fillBlock( type, addr ) {
		var data = window.wp && wp.data;
		if ( ! data || ! data.dispatch( 'wc/store/cart' ) ) {
			warn( 'Checkout block data store not found.' );
			return true;
		}
		// Countries the store sells or ships to have allowBilling / allowShipping set to true.
		// Others may be listed too (for their address format) without those flags.
		var countries = countryData() || {};
		var flag = type === 'shipping' ? 'allowShipping' : 'allowBilling';
		var usesFlags = Object.keys( countries ).some( function ( cc ) {
			return countries[ cc ] && countries[ cc ][ flag ] === true;
		} );
		if ( usesFlags && ! ( countries[ addr.country ] && countries[ addr.country ][ flag ] === true ) ) {
			return false;
		}
		var next = {
			address_1: addr.address_1,
			city: addr.city,
			postcode: addr.postcode,
			country: addr.country,
			state: addr.state || '',
		};
		var customer = data.select( 'wc/store/cart' ).getCustomerData();
		var current = ( type === 'shipping' ? customer.shippingAddress : customer.billingAddress ) || {};
		var unit = unitValue( type, current.address_2 || '', addr.address_2 );
		if ( unit !== null ) {
			next.address_2 = unit;
		}
		var cart = data.dispatch( 'wc/store/cart' );
		if ( type === 'shipping' ) {
			cart.setShippingAddress( next );
			// "Use same address for billing" copies typed changes in the form, not store updates.
			var checkout = data.select( 'wc/store/checkout' );
			if ( checkout && checkout.getUseShippingAsBilling && checkout.getUseShippingAsBilling() ) {
				var copy = Object.assign( {}, data.select( 'wc/store/cart' ).getCustomerData().shippingAddress );
				delete copy.email; // Billing keeps its own email.
				cart.setBillingAddress( copy );
			}
		} else {
			cart.setBillingAddress( next );
		}
		return true;
	}

	function fillClassic( type, addr ) {
		var $ = window.jQuery;
		function el( key ) {
			return document.getElementById( type + '_' + key );
		}
		function set( key, value ) {
			var field = el( key );
			if ( ! field || value === undefined || value === null ) {
				return;
			}
			field.value = value;
			field.dispatchEvent( new Event( 'input', { bubbles: true } ) );
			if ( $ ) {
				$( field ).trigger( 'change' );
			} else {
				field.dispatchEvent( new Event( 'change', { bubbles: true } ) );
			}
		}

		var country = el( 'country' );
		if ( country && country.tagName === 'SELECT' ) {
			var exists = Array.prototype.some.call( country.options, function ( o ) {
				return o.value === addr.country;
			} );
			if ( ! exists ) {
				return false;
			}
		} else if ( country && country.value && country.value !== addr.country ) {
			return false; // The store sells to a single country.
		}
		if ( country && country.value !== addr.country ) {
			set( 'country', addr.country ); // WooCommerce rebuilds the state field here.
		}

		var stateField = el( 'state' );
		if ( stateField && addr.state ) {
			if ( stateField.tagName === 'SELECT' ) {
				var has = Array.prototype.some.call( stateField.options, function ( o ) {
					return o.value === addr.state;
				} );
				if ( has ) {
					set( 'state', addr.state );
				}
			} else if ( stateField.type !== 'hidden' ) {
				set( 'state', addr.state );
			}
		}
		set( 'address_1', addr.address_1 );
		var unitField = el( 'address_2' );
		var unit = unitValue( type, unitField ? unitField.value : '', addr.address_2 );
		if ( unit !== null ) {
			set( 'address_2', unit );
		}
		set( 'city', addr.city );
		set( 'postcode', addr.postcode );

		if ( $ ) {
			$( document.body ).trigger( 'update_checkout' );
		}
		return true;
	}

	/* ---------- Events ---------- */

	document.addEventListener(
		'input',
		function ( e ) {
			if ( s.filling || s.disabled ) {
				return;
			}
			var info = fieldInfo( e.target );
			if ( ! info ) {
				return;
			}
			s.input = e.target;
			s.info = info;
			setAria( e.target );
			hideMessage();
			clearTimeout( s.timer );
			var q = e.target.value.trim();
			if ( q.length < MIN_CHARS ) {
				s.seq++;
				hide();
				return;
			}
			s.timer = setTimeout( function () {
				search( q );
			}, 250 );
		},
		true
	);

	document.addEventListener(
		'keydown',
		function ( e ) {
			if ( ! s.box || s.box.hidden || e.target !== s.input ) {
				return;
			}
			if ( e.key === 'ArrowDown' ) {
				e.preventDefault();
				move( 1 );
			} else if ( e.key === 'ArrowUp' ) {
				e.preventDefault();
				move( -1 );
			} else if ( e.key === 'Enter' && s.active > -1 ) {
				e.preventDefault();
				e.stopPropagation();
				choose( s.active );
			} else if ( e.key === 'Escape' ) {
				e.preventDefault();
				hide();
			} else if ( e.key === 'Tab' ) {
				hide();
			}
		},
		true
	);

	document.addEventListener(
		'focusout',
		function ( e ) {
			if ( e.target === s.input ) {
				setTimeout( function () {
					if ( document.activeElement !== s.input ) {
						hide();
					}
				}, 150 );
			}
		},
		true
	);
} )();
