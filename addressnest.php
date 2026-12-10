<?php
/**
 * Plugin Name:       AddressNest – Checkout Address Autocomplete with Google Maps
 * Plugin URI:        https://fusion64.com/woocommerce-plugins
 * Description:       Address autocomplete, using Google Maps, for the WooCommerce Checkout block and classic checkout. Customers pick their address from suggestions and the street, city, state, postcode and country fill in.
 * Version:           1.0.0
 * Requires at least: 6.5
 * Requires PHP:      7.4
 * Requires Plugins:  woocommerce
 * Author:            Fusion64
 * Author URI:        https://fusion64.com
 * License:           GPLv2 or later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       addressnest
 * WC requires at least: 9.0
 * WC tested up to:   11.3
 *
 * @package AddressNest
 */

defined( 'ABSPATH' ) || exit;

define( 'F64AA_VERSION', '1.0.0' );
define( 'F64AA_FILE', __FILE__ );

add_action(
	'before_woocommerce_init',
	function () {
		if ( class_exists( \Automattic\WooCommerce\Utilities\FeaturesUtil::class ) ) {
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', __FILE__, true );
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'cart_checkout_blocks', __FILE__, true );
		}
	}
);

/**
 * Main plugin class.
 */
final class F64AA_Plugin {

	/**
	 * Google allows at most 15 region codes per autocomplete request.
	 */
	const MAX_REGIONS = 15;

	/**
	 * Boot hooks.
	 */
	public static function init() {
		if ( ! class_exists( 'WooCommerce' ) ) {
			return;
		}
		add_filter( 'woocommerce_get_settings_pages', array( __CLASS__, 'add_settings_page' ) );
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'enqueue' ) );
		add_action( 'admin_notices', array( __CLASS__, 'missing_key_notice' ) );
		add_filter( 'plugin_action_links_' . plugin_basename( __FILE__ ), array( __CLASS__, 'action_links' ) );

		add_action( 'admin_init', array( __CLASS__, 'privacy_policy_content' ) );

		require_once __DIR__ . '/includes/class-f64aa-review-notice.php';
		F64AA_Review_Notice::init();

		/**
		 * Fires after Address Autocomplete has loaded. Extensions hook in here.
		 */
		do_action( 'f64aa_loaded' );
	}

	/**
	 * Suggested text for the site's privacy policy (Settings > Privacy).
	 */
	public static function privacy_policy_content() {
		if ( ! function_exists( 'wp_add_privacy_policy_content' ) ) {
			return;
		}
		$content = '<p>' . esc_html__( 'When you type your address at checkout, the text you type is sent to Google Maps Platform (Google LLC) to suggest matching addresses. Google also receives your IP address and browser details. When you pick a suggestion, the full address is fetched from Google and filled into the checkout form. Google\'s privacy policy: https://policies.google.com/privacy', 'addressnest' ) . '</p>';
		wp_add_privacy_policy_content( __( 'AddressNest', 'addressnest' ), wp_kses_post( wpautop( $content, false ) ) );
	}

	/**
	 * Register the settings tab.
	 *
	 * @param array $pages Settings pages.
	 * @return array
	 */
	public static function add_settings_page( $pages ) {
		$pages[] = require __DIR__ . '/includes/class-f64aa-settings.php';
		return $pages;
	}

	/**
	 * Settings page URL.
	 *
	 * @return string
	 */
	public static function settings_url() {
		return admin_url( 'admin.php?page=wc-settings&tab=f64aa' );
	}

	/**
	 * Add a Settings link on the Plugins screen.
	 *
	 * @param array $links Links.
	 * @return array
	 */
	public static function action_links( $links ) {
		array_unshift( $links, '<a href="' . esc_url( self::settings_url() ) . '">' . esc_html__( 'Settings', 'addressnest' ) . '</a>' );
		return $links;
	}

	/**
	 * Saved Google API key.
	 *
	 * @return string
	 */
	public static function api_key() {
		return trim( (string) get_option( 'f64aa_api_key', '' ) );
	}

	/**
	 * Whether autocomplete is switched on.
	 *
	 * @return bool
	 */
	public static function is_enabled() {
		return 'yes' === get_option( 'f64aa_enabled', 'yes' );
	}

	/**
	 * Address types (billing/shipping) that get autocomplete.
	 *
	 * @return string[]
	 */
	public static function types() {
		$types = array();
		foreach ( array( 'billing', 'shipping' ) as $type ) {
			if ( 'yes' === get_option( 'f64aa_' . $type, 'yes' ) ) {
				$types[] = $type;
			}
		}
		return $types;
	}

	/**
	 * Countries to limit suggestions to, per address type.
	 *
	 * Uses the countries the store sells or ships to. Google accepts at most
	 * 15 countries, so stores selling to more countries get worldwide suggestions.
	 *
	 * @return array billing => string[], shipping => string[]
	 */
	public static function regions() {
		$regions = array(
			'billing'  => array(),
			'shipping' => array(),
		);
		if ( 'yes' !== get_option( 'f64aa_restrict_countries', 'yes' ) ) {
			return $regions;
		}
		$countries = WC()->countries;
		$lists     = array(
			'billing'  => array_keys( (array) $countries->get_allowed_countries() ),
			'shipping' => array_keys( (array) $countries->get_shipping_countries() ),
		);
		foreach ( $lists as $type => $codes ) {
			if ( $codes && count( $codes ) <= self::MAX_REGIONS ) {
				$regions[ $type ] = array_values( array_map( 'strtolower', $codes ) );
			}
		}
		/**
		 * Filter the countries suggestions are limited to (lowercase ISO codes, at most 15).
		 *
		 * @param array $regions billing => codes, shipping => codes.
		 */
		return (array) apply_filters( 'f64aa_regions', $regions );
	}

	/**
	 * Load the script on the checkout page.
	 */
	public static function enqueue() {
		$types = self::types();
		$load  = self::is_enabled() && '' !== self::api_key() && $types && function_exists( 'is_checkout' ) && is_checkout() && ! is_order_received_page();
		/**
		 * Filter whether to load address autocomplete on the current page.
		 *
		 * @param bool $load Whether to load.
		 */
		if ( ! apply_filters( 'f64aa_load', $load ) ) {
			return;
		}

		$url = plugin_dir_url( __FILE__ );
		wp_enqueue_style( 'f64aa', $url . 'assets/css/address-autocomplete.css', array(), F64AA_VERSION );
		wp_enqueue_script(
			'f64aa',
			$url . 'assets/js/address-autocomplete.js',
			array(),
			F64AA_VERSION,
			array(
				'in_footer' => true,
				'strategy'  => 'defer',
			)
		);
		$config = array(
			'key'          => self::api_key(),
			'types'        => $types,
			'regions'      => self::regions(),
			'language'     => str_replace( '_', '-', determine_locale() ),
			/**
			 * Filter the Google place types suggestions are limited to (at most 5).
			 * Empty means no limit.
			 *
			 * @param string[] $types Place types, for example array( 'street_address', 'premise' ).
			 */
			'primaryTypes' => array_values( (array) apply_filters( 'f64aa_primary_types', array() ) ),
			'i18n'         => array(
				'suggestions' => __( 'Address suggestions', 'addressnest' ),
				'notSold'     => __( 'Sorry, we do not deliver to this country.', 'addressnest' ),
			),
			// Extra inputs to attach to: id => array( 'type' => 'billing', 'block' => false ).
			'extraFields'  => array(),
			// Place fields to request after a pick. Each field may change Google's billing.
			'placeFields'  => array( 'addressComponents' ),
		);
		/**
		 * Filter the settings passed to the checkout script.
		 *
		 * @param array $config Script settings.
		 */
		$config = (array) apply_filters( 'f64aa_script_config', $config );
		if ( empty( $config['extraFields'] ) ) {
			$config['extraFields'] = new stdClass(); // Keep it a JS object, not an array.
		}
		wp_localize_script( 'f64aa', 'f64aaConfig', $config );
	}

	/**
	 * Remind admins to add an API key.
	 */
	public static function missing_key_notice() {
		if ( ! current_user_can( 'manage_woocommerce' ) || ! self::is_enabled() || '' !== self::api_key() ) {
			return;
		}
		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
		if ( ! $screen || ! in_array( $screen->id, array( 'plugins', 'woocommerce_page_wc-settings' ), true ) ) {
			return;
		}
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- display only.
		if ( isset( $_GET['tab'] ) && 'f64aa' === $_GET['tab'] ) {
			return;
		}
		printf(
			'<div class="notice notice-warning"><p>%s <a href="%s">%s</a></p></div>',
			esc_html__( 'AddressNest needs a Google Maps API key before it can suggest addresses.', 'addressnest' ),
			esc_url( self::settings_url() ),
			esc_html__( 'Add your key', 'addressnest' )
		);
	}
}

add_action( 'plugins_loaded', array( 'F64AA_Plugin', 'init' ) );
