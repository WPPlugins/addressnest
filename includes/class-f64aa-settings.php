<?php
/**
 * WooCommerce > Settings > Address Autocomplete tab.
 *
 * @package AddressNest
 */

defined( 'ABSPATH' ) || exit;

if ( ! class_exists( 'F64AA_Settings' ) ) :

	/**
	 * Settings page.
	 */
	class F64AA_Settings extends WC_Settings_Page {

		/**
		 * Constructor.
		 */
		public function __construct() {
			$this->id    = 'f64aa';
			$this->label = __( 'Address Autocomplete', 'addressnest' );
			parent::__construct();
		}

		/**
		 * Settings for the only section.
		 *
		 * @return array
		 */
		protected function get_settings_for_default_section() {
			$help = sprintf(
				/* translators: 1: Google Cloud console link, 2: Maps JavaScript API, 3: Places API (New). */
				__( 'In the %1$s, create a project with billing turned on, enable the %2$s and %3$s, then create an API key. Restrict the key to your website address and to those two APIs. Google includes a free monthly allowance; see Google\'s pricing page for the current limits.', 'addressnest' ),
				'<a href="https://console.cloud.google.com/google/maps-apis/credentials" target="_blank" rel="noopener noreferrer">' . esc_html__( 'Google Cloud console', 'addressnest' ) . '</a>',
				'<strong>Maps JavaScript API</strong>',
				'<strong>Places API (New)</strong>'
			);

			$settings = array(
				array(
					'title' => __( 'Address Autocomplete', 'addressnest' ),
					'type'  => 'title',
					'desc'  => __( 'Customers start typing their street address at checkout and pick it from Google suggestions. Street, city, state, postcode and country fill in automatically. Works on the Checkout block and the classic checkout.', 'addressnest' ),
					'id'    => 'f64aa_main',
				),
				array(
					'title'   => __( 'Enable', 'addressnest' ),
					'desc'    => __( 'Suggest addresses at checkout', 'addressnest' ),
					'id'      => 'f64aa_enabled',
					'type'    => 'checkbox',
					'default' => 'yes',
				),
				array(
					'title'             => __( 'Google Maps API key', 'addressnest' ),
					'desc'              => $help,
					'id'                => 'f64aa_api_key',
					'type'              => 'text',
					'default'           => '',
					'css'               => 'min-width:360px;',
					'custom_attributes' => array(
						'autocomplete' => 'off',
						'spellcheck'   => 'false',
					),
				),
				array(
					'title'         => __( 'Address fields', 'addressnest' ),
					'desc'          => __( 'Billing address', 'addressnest' ),
					'id'            => 'f64aa_billing',
					'type'          => 'checkbox',
					'default'       => 'yes',
					'checkboxgroup' => 'start',
				),
				array(
					'desc'          => __( 'Shipping address', 'addressnest' ),
					'id'            => 'f64aa_shipping',
					'type'          => 'checkbox',
					'default'       => 'yes',
					'checkboxgroup' => 'end',
				),
				array(
					'title'    => __( 'Countries', 'addressnest' ),
					'desc'     => __( 'Only suggest addresses in the countries you sell and ship to', 'addressnest' ),
					'desc_tip' => __( 'Uses the selling and shipping locations in WooCommerce > Settings > General. Google allows up to 15 countries; if you sell to more, suggestions come from every country.', 'addressnest' ),
					'id'       => 'f64aa_restrict_countries',
					'type'     => 'checkbox',
					'default'  => 'yes',
				),
				array(
					'type' => 'sectionend',
					'id'   => 'f64aa_main',
				),
			);

			/**
			 * Filter the Address Autocomplete settings. Extensions add their own fields here.
			 *
			 * @param array $settings WooCommerce settings API fields.
			 */
			return (array) apply_filters( 'f64aa_settings', $settings );
		}
	}

endif;

return new F64AA_Settings();
